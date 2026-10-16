#!/bin/bash
# Selective download from a remote ZIP using shell curl (reliable through this
# proxy) + python for ZIP parsing (no network in python).
# Usage: dl.sh <zip_url> <out_dir> <stems_file> [jobs]
set -u
URL="$1"; OUTDIR="$2"; STEMS="$3"; JOBS="${4:-4}"
WORK="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUTDIR"

echo "[1/4] HEAD $URL" >&2
SIZE=""
for i in 1 2 3 4 5; do
  SIZE=$(curl -skL --max-time 60 -I "$URL" 2>/dev/null | grep -i '^content-length:' | tail -1 | awk '{print $2}' | tr -d '\r')
  if [[ "$SIZE" =~ ^[0-9]+$ ]] && [ "$SIZE" -gt 1000000 ]; then break; fi
  echo "HEAD attempt $i failed, retrying..." >&2
  sleep 3
  SIZE=""
done
if [[ ! "$SIZE" =~ ^[0-9]+$ ]]; then echo "FATAL: could not get size" >&2; exit 1; fi
echo "size=$SIZE" >&2

echo "[2/4] fetching EOCD + central directory" >&2
TAIL_N=70000
curl -skL --max-time 120 -r "$((SIZE - TAIL_N))-$((SIZE - 1))" "$URL" -o /tmp/cd_tail.bin
python3 - "$SIZE" << 'PYEOF' > /tmp/cd_info.txt
import struct, sys
size = int(sys.argv[1])
tail = open('/tmp/cd_tail.bin','rb').read()
eocd_off = tail.rfind(b'PK\x05\x06')
eocd = tail[eocd_off:]
(_, _, _, cd_count, cd_size, cd_offset, _) = struct.unpack('<HHHHIIH', eocd[4:22])
if cd_offset == 0xFFFFFFFF:
    loc_off = tail.rfind(b'PK\x06\x07', 0, eocd_off)
    (z64_off,) = struct.unpack('<Q', tail[loc_off+8:loc_off+16])
    print(f"Z64OFF {z64_off}")
    print(f"CD {cd_count} {cd_size} ZIP64")
else:
    print(f"CD {cd_count} {cd_size} {cd_offset}")
PYEOF
cat /tmp/cd_info.txt >&2

if grep -q ZIP64 /tmp/cd_info.txt; then
  Z64OFF=$(awk '/Z64OFF/{print $2}' /tmp/cd_info.txt)
  curl -skL --max-time 60 -r "${Z64OFF}-$((Z64OFF + 55))" "$URL" -o /tmp/z64.bin
  read CD_COUNT CD_SIZE CD_OFFSET < <(python3 -c "
import struct
z=open('/tmp/z64.bin','rb').read()
print(int(struct.unpack('<Q', z[32:40])[0]), int(struct.unpack('<Q', z[40:48])[0]), int(struct.unpack('<Q', z[48:56])[0]))")
else
  read CD_COUNT CD_SIZE CD_OFFSET < <(awk '/^CD/{print $2, $3, $4}' /tmp/cd_info.txt)
fi
echo "central directory: count=$CD_COUNT size=$CD_SIZE offset=$CD_OFFSET" >&2
curl -skL --max-time 300 -r "${CD_OFFSET}-$((CD_OFFSET + CD_SIZE - 1))" "$URL" -o /tmp/cd.bin
ls -la /tmp/cd.bin >&2

echo "[3/4] parsing central directory" >&2
python3 - /tmp/cd.bin > /tmp/entries.txt << 'PYEOF'
import struct, sys
cd = open(sys.argv[1],'rb').read()
p, out = 0, []
while p < len(cd) and cd[p:p+4] == b'PK\x01\x02':
    method = struct.unpack('<H', cd[p+10:p+12])[0]
    comp = struct.unpack('<I', cd[p+20:p+24])[0]
    fn_len, extra_len, com_len = struct.unpack('<HHH', cd[p+28:p+34])
    lfh = struct.unpack('<I', cd[p+42:p+46])[0]
    name = cd[p+46:p+46+fn_len].decode('utf-8','replace')
    extra = cd[p+46+fn_len:p+46+fn_len+extra_len]
    if lfh == 0xFFFFFFFF or comp == 0xFFFFFFFF:
        ep, vals = 0, []
        while ep + 4 <= len(extra):
            tag, sz = struct.unpack('<HH', extra[ep:ep+4])
            if tag == 1:
                vals = list(struct.unpack('<%dQ' % (sz//8), extra[ep+4:ep+4+sz])); break
            ep += 4 + sz
        vi = 0
        if comp == 0xFFFFFFFF: comp = vals[vi]; vi += 1
        if lfh == 0xFFFFFFFF: lfh = vals[vi]; vi += 1
    out.append(f"{name}\t{lfh}\t{comp}\t{method}")
    p += 46 + fn_len + extra_len + com_len
open('/tmp/entries.txt','w').write('\n'.join(out) + '\n')
print(f"parsed {len(out)} entries", file=sys.stderr)
PYEOF

echo "[4/4] downloading wanted files" >&2
# build fetch list: for each stem, find entry -> (url_range, dest)
python3 - "$URL" "$OUTDIR" "$STEMS" << 'PYEOF' > /tmp/fetch.sh
import os, sys
url, outdir, stems_f = sys.argv[1], sys.argv[2], sys.argv[3]
stems = set(l.strip() for l in open(stems_f) if l.strip())
by_stem = {}
for line in open('/tmp/entries.txt'):
    name, lfh, comp, method = line.rstrip('\n').split('\t')
    base = os.path.basename(name)
    stem, ext = os.path.splitext(base)
    if ext.lower() in ('.jpg','.jpeg','.png'):
        by_stem.setdefault(stem, (name, int(lfh), int(comp), int(method), base))
n = 0
for s in stems:
    if s not in by_stem: continue
    name, lfh, comp, method, base = by_stem[s]
    dest = os.path.join(outdir, base)
    if os.path.exists(dest) and os.path.getsize(dest) > 0: continue
    # fetch local header (up to 70 bytes) to get data offset, then data
    # do it in one bash function call per file
    print(f"fetch_one {lfh} {comp} {method} {dest}")
    n += 1
print(f"echo \"queued {n} files\"", file=sys.stderr)
PYEOF

fetch_one() { # lfh_off comp_size method dest
  local lfh=$1 comp=$2 method=$3 dest=$4
  # read local header to find data offset
  hdr=$(curl -skL --max-time 60 -r "${lfh}-$((lfh + 69))" "$URL" | python3 -c "
import sys
h = sys.stdin.buffer.read()
fn, ex = int.from_bytes(h[26:28],'little'), int.from_bytes(h[28:30],'little')
print(30 + fn + ex)")
  if [ "$method" = "8" ]; then
    curl -skL --max-time 120 --retry 3 -r "$((lfh + hdr))-$((lfh + hdr + comp - 1))" "$URL" \
      | python3 -c "import sys, zlib; sys.stdout.buffer.write(zlib.decompress(sys.stdin.buffer.read(), -15))" \
      > "${dest}.part" \
      && mv "${dest}.part" "$dest" \
      || echo "FAILED $dest" >&2
  else
    curl -skL --max-time 120 --retry 3 -r "$((lfh + hdr))-$((lfh + hdr + comp - 1))" "$URL" -o "${dest}.part" \
      && mv "${dest}.part" "$dest" \
      || echo "FAILED $dest" >&2
  fi
}
export -f fetch_one
export URL
# shellcheck disable=SC1090
source /tmp/fetch.sh | grep ^fetch_one | xargs -P "$JOBS" -I{} bash -c '{}'
echo "done: $(ls "$OUTDIR" | wc -l) files in $OUTDIR" >&2
