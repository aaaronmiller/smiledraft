"""Selectively download individual files from a remote ZIP via HTTP Range requests.

Reads the ZIP central directory (at the end of the file), then fetches only
the byte ranges for wanted entries. Avoids downloading multi-GB zips whole.
"""
import os
import struct
import subprocess
import sys
import urllib.request
import zlib

EOCD_SIG = b"PK\x05\x06"
CD_SIG = b"PK\x01\x02"
LFH_SIG = b"PK\x03\x04"


def _curl(url, extra_args, retries=4):
    import time as _t
    last = None
    for attempt in range(retries):
        try:
            p = subprocess.run(
                ["curl", "-sk", "--max-time", "180", "-L", url] + extra_args,
                capture_output=True, timeout=200)
            if p.returncode != 0:
                raise RuntimeError(f"curl exit {p.returncode}: {p.stderr[:200]}")
            return p.stdout, p.stderr
        except Exception as e:
            last = e
            _t.sleep(2 * (attempt + 1))
    raise RuntimeError(f"curl failed after {retries} tries: {last}")


def _get(url, start, end, retries=4):
    out, _ = _curl(url, ["-r", f"{start}-{end}"], retries=retries)
    if not out:
        raise RuntimeError(f"Range {start}-{end} returned empty")
    return out


def _head_size(url, retries=5):
    out, _ = _curl(url, ["-I"], retries=retries)
    # -L follows redirects; take the LAST Content-Length (final response)
    size = None
    for line in out.decode("latin1").splitlines():
        if line.lower().startswith("content-length:"):
            size = int(line.split(":", 1)[1].strip())
    if size is None:
        raise RuntimeError("Content-Length not found in HEAD response")
    return size


def list_entries(url):
    """Return {filename: (local_header_offset, comp_size, method)}."""
    size = _head_size(url)
    # EOCD is within last 64KB+22 bytes
    tail_n = min(size, 70000)
    tail = _get(url, size - tail_n, size - 1)
    eocd_off = tail.rfind(EOCD_SIG)
    if eocd_off < 0:
        raise RuntimeError("EOCD not found")
    eocd = tail[eocd_off:]
    # EOCD layout: sig(4) disk_num(2) cd_disk(2) cd_disk_entries(2) cd_total(2)
    #              cd_size(4) cd_offset(4) comment_len(2)
    (_, _, _, cd_count, cd_size, cd_offset, _) = struct.unpack("<HHHHIIH", eocd[4:22])
    if cd_offset == 0xFFFFFFFF or cd_size == 0xFFFFFFFF:
        # ZIP64: locator (PK\x06\x07) sits just before EOCD
        loc_sig = b"PK\x06\x07"
        loc_off = tail.rfind(loc_sig, 0, eocd_off)
        if loc_off < 0:
            raise RuntimeError("ZIP64 EOCD locator not found")
        (z64_eocd_off,) = struct.unpack("<Q", tail[loc_off + 8:loc_off + 16])
        # fetch ZIP64 EOCD record header (56 bytes fixed part)
        z64 = _get(url, z64_eocd_off, z64_eocd_off + 55)
        assert z64[:4] == b"PK\x06\x06", "bad ZIP64 EOCD sig"
        (cd_count,) = struct.unpack("<Q", z64[32:40])
        (cd_size,) = struct.unpack("<Q", z64[40:48])
        (cd_offset,) = struct.unpack("<Q", z64[48:56])
    cd = _get(url, cd_offset, cd_offset + cd_size - 1)
    entries = {}
    p = 0
    while p < len(cd):
        if cd[p:p + 4] != CD_SIG:
            break
        method = struct.unpack("<H", cd[p + 10:p + 12])[0]
        comp_size = struct.unpack("<I", cd[p + 20:p + 24])[0]
        fn_len = struct.unpack("<H", cd[p + 28:p + 30])[0]
        extra_len = struct.unpack("<H", cd[p + 30:p + 32])[0]
        comment_len = struct.unpack("<H", cd[p + 32:p + 34])[0]
        lfh_off = struct.unpack("<I", cd[p + 42:p + 46])[0]
        name = cd[p + 46:p + 46 + fn_len].decode("utf-8", "replace")
        extra = cd[p + 46 + fn_len:p + 46 + fn_len + extra_len]
        if lfh_off == 0xFFFFFFFF or comp_size == 0xFFFFFFFF:
            # ZIP64 extra field (tag 0x0001): 8-byte values in fixed order
            # (uncomp, comp, header offset, disk) for fields that were maxed.
            ep = 0
            vals = []
            while ep + 4 <= len(extra):
                tag, sz = struct.unpack("<HH", extra[ep:ep + 4])
                if tag == 1:
                    vals = list(struct.unpack("<%dQ" % (sz // 8), extra[ep + 4:ep + 4 + sz]))
                    break
                ep += 4 + sz
            vi = 0
            if comp_size == 0xFFFFFFFF:
                comp_size = vals[vi]; vi += 1
            if lfh_off == 0xFFFFFFFF:
                lfh_off = vals[vi]; vi += 1
        entries[name] = (lfh_off, comp_size, method)
        p += 46 + fn_len + extra_len + comment_len
    return entries, size


def download_entry(url, lfh_off, comp_size, method, dest_path):
    # local header: read enough to skip it (30 + fn_len + extra_len)
    hdr = _get(url, lfh_off, lfh_off + 64)
    assert hdr[:4] == LFH_SIG
    fn_len = struct.unpack("<H", hdr[26:28])[0]
    extra_len = struct.unpack("<H", hdr[28:30])[0]
    data_off = lfh_off + 30 + fn_len + extra_len
    raw = _get(url, data_off, data_off + comp_size - 1)
    if method == 8:  # deflate
        decomp = zlib.decompress(raw, -15)
    elif method == 0:  # stored
        decomp = raw
    else:
        raise RuntimeError(f"unsupported method {method}")
    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    with open(dest_path, "wb") as f:
        f.write(decomp)
    return len(decomp)


def main():
    # args: zip_url, out_dir, stems_file (one stem per line) [--jobs N]
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("url")
    ap.add_argument("out_dir")
    ap.add_argument("stems_file")
    ap.add_argument("--jobs", type=int, default=8)
    a = ap.parse_args()
    url, out_dir, stems_file = a.url, a.out_dir, a.stems_file
    with open(stems_file) as f:
        stems = [l.strip() for l in f if l.strip()]
    print(f"listing {url} ...", flush=True)
    entries, size = list_entries(url)
    print(f"zip size {size/1e9:.2f} GB, {len(entries)} entries", flush=True)
    # map stem -> entry name (try common layouts)
    by_stem = {}
    for name in entries:
        base = os.path.basename(name)
        stem, ext = os.path.splitext(base)
        if ext.lower() in (".jpg", ".jpeg", ".png"):
            by_stem.setdefault(stem, name)
    jobs = []
    for s in stems:
        if s not in by_stem:
            continue
        name = by_stem[s]
        dest = os.path.join(out_dir, os.path.basename(name))
        if os.path.exists(dest) and os.path.getsize(dest) > 0:
            continue
        lfh_off, comp_size, method = entries[name]
        jobs.append((name, lfh_off, comp_size, method, dest))
    print(f"downloading {len(jobs)} files with {a.jobs} workers ...", flush=True)
    from concurrent.futures import ThreadPoolExecutor
    import threading
    total = [0]
    done = [0]
    lock = threading.Lock()

    def one(job):
        name, lfh_off, comp_size, method, dest = job
        try:
            n = download_entry(url, lfh_off, comp_size, method, dest)
        except Exception as e:
            print(f"  FAILED {name}: {e}", flush=True)
            return
        with lock:
            total[0] += n
            done[0] += 1
            if done[0] % 100 == 0:
                print(f"  {done[0]}/{len(jobs)} ({total[0]/1e9:.2f} GB)", flush=True)

    with ThreadPoolExecutor(max_workers=a.jobs) as ex:
        list(ex.map(one, jobs))
    print(f"done: {done[0]}/{len(jobs)} files, {total[0]/1e9:.2f} GB", flush=True)


if __name__ == "__main__":
    main()
