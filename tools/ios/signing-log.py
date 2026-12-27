"""Prints the useful lines of Xcode's distribution logs after a signing failure.
The build log is public, so tokens, emails, long IDs and certificate owner names are removed."""
import glob, os, re, sys

KEEP = re.compile(r'error|denied|forbidden|fail|status ?code|HTTP/|unauthor|agreement|"(code|title|detail|resultString|userString)"', re.I)
HIDE = [
    (re.compile(r'eyJ[\w-]+(\.[\w-]+)*'), '[token]'),
    (re.compile(r'(?i)(authorization|cookie|session|bearer)[^\n]*'), r'\1 [hidden]'),
    (re.compile(r'[\w.+-]+@[\w-]+\.[\w.]+'), '[email]'),
    (re.compile(r'((?:Apple|iPhone|iOS) (?:Distribution|Development|Developer)): [^("\n]+'), r'\1: [name] '),
    (re.compile(r'(?i)("?(?:first|last|full|team|display|person|provider)[ _]?name"?\s*[=:]\s*)("[^"]*"|[^;,\n]+)'), r'\1[name]'),
    (re.compile(r'[A-Za-z0-9+/=]{60,}'), '[data]'),
    (re.compile(r'\b[0-9A-Fa-f]{8}-(?:[0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}\b'), '[id]'),
]


def clean(line):
    for pat, to in HIDE:
        line = pat.sub(to, line)
    return line[:600]


def main(root):
    for f in sorted(glob.glob(os.path.join(root, '**', '*.xcdistributionlogs', '*.log'), recursive=True)):
        print('==', os.path.basename(f))
        seen, out = set(), []
        for line in open(f, errors='replace'):
            if KEEP.search(line):
                c = clean(line.rstrip())
                key = re.sub(r'\d', '', c)
                if key not in seen:
                    seen.add(key)
                    out.append(c)
        print('\n'.join(out[:60]))


if __name__ == '__main__':
    main(sys.argv[1])
