"""WP-00m: write annotator-2 labels (independent by-eye traces) in exact eval/labels/ format."""

import json
import os

OUT = '/home/hatch/workspace/repos/smiledraft-wp00m/eval/labels-annotator2'

A = 'upper'
B = 'lower'

TRACES = {
    'synthetic-01': [
        (A, [(652,990),(700,978),(745,970),(790,965),(835,967),(880,975),(920,985),(955,992),(940,1010),(905,1028),(865,1040),(820,1048),(775,1048),(730,1040),(695,1028),(665,1012)]),
        (B, [(702,1063),(740,1062),(780,1063),(820,1062),(855,1059),(868,1058),(860,1072),(820,1082),(770,1084),(720,1080),(702,1070)]),
    ],
    'synthetic-02': [
        (A, [(608,982),(650,968),(700,960),(760,958),(820,962),(860,970),(875,978),(865,1000),(838,1020),(795,1031),(750,1032),(708,1025),(670,1010),(635,995)]),
        (B, [(680,1042),(720,1042),(760,1041),(795,1040),(808,1040),(800,1052),(760,1056),(720,1055),(688,1050)]),
    ],
    'synthetic-05': [
        (A, [(610,975),(680,962),(760,955),(830,955),(900,962),(950,978),(988,995),(975,1020),(940,1045),(890,1062),(830,1072),(770,1072),(720,1060),(670,1040),(630,1015)]),
        (B, [(640,1095),(700,1090),(780,1092),(860,1092),(920,1095),(962,1098),(948,1118),(880,1132),(800,1136),(720,1130),(662,1118)]),
    ],
    'synthetic-06': [
        (A, [(645,990),(700,978),(760,972),(820,972),(880,978),(930,988),(965,998),(950,1015),(910,1040),(860,1055),(810,1062),(760,1062),(710,1055),(670,1040),(648,1015)]),
        (B, [(705,1073),(760,1072),(820,1073),(880,1075),(923,1078),(905,1092),(840,1097),(770,1096),(720,1090)]),
    ],
    'synthetic-07': [
        (A, [(590,985),(660,975),(740,970),(810,968),(880,972),(940,980),(985,995),(960,1015),(900,1040),(830,1052),(760,1055),(690,1048),(630,1028),(595,1005)]),
        (B, [(600,1095),(680,1088),(760,1085),(830,1086),(900,1092),(960,1096),(975,1098),(955,1112),(870,1120),(790,1123),(710,1120),(640,1110)]),
    ],
    'synthetic-15': [
        (A, [(645,1015),(700,1005),(760,1000),(820,1000),(880,1008),(925,1020),(905,1035),(860,1058),(800,1068),(745,1068),(690,1058),(655,1040)]),
        (B, [(742,1074),(790,1074),(838,1076),(820,1084),(770,1085),(745,1080)]),
    ],
    'synthetic-23': [
        (A, [(740,965),(790,958),(840,958),(880,962),(892,968),(870,988),(820,995),(770,995),(745,985)]),
    ],
    'synthetic-30': [
        (A, [(945,1045),(1000,1030),(1060,1025),(1120,1030),(1180,1045),(1210,1060),(1190,1080),(1130,1095),(1070,1100),(1010,1098),(965,1085)]),
        (B, [(925,1108),(990,1102),(1060,1102),(1130,1106),(1185,1112),(1198,1115),(1180,1135),(1120,1150),(1050,1155),(990,1150),(940,1135)]),
    ],
}

CONVENTION = (
    "annotator-2 (independent): traced by eye from coordinate-grid mouth crops "
    "(40px/20px absolute-1600-space grid, no access to the original labels). "
    "Convention: visible enamel band only (no gums, lips, tongue, mouth shadow); "
    "braces brackets treated as part of the tooth band (band outer boundary, "
    "not enamel-only notches); back molars included only where enamel is "
    "distinguishable from shadow; slivers traced as visible; bite edge = "
    "lowest visible enamel pixel."
)

os.makedirs(OUT, exist_ok=True)
for stem, arches in TRACES.items():
    doc = {
        'image': f'{stem}.jpg',
        'width': 1600,
        'height': 1600,
        'synthetic': True,
        'labelledBy': 'agent (Muse subagent): second independent annotator; traced by eye from coordinate-grid mouth crops; did not view eval/labels/ before tracing',
        'teeth': [{'arch': arch, 'points': [list(p) for p in pts]} for arch, pts in arches],
        'notes': 'Synthetic faces; agent-produced labels = self-consistency signal only, NOT a real accuracy claim. See spike/eval/inter-annotator-agreement-wp00m.py for the comparison.',
        'annotator2Convention': CONVENTION,
    }
    with open(os.path.join(OUT, f'{stem}.json'), 'w') as f:
        json.dump(doc, f, indent=2)
    print('wrote', f'{stem}.json', f'({len(arches)} arch(es))')
