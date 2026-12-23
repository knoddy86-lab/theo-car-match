#!/usr/bin/env python3
"""Make the FULL build (WIN11A theo-sync\\game and the Desktop copy) from this repo (the GitHub Pages build).

The Pages build has no clips that say family or relative names (rule from v54). The full build is the same files
plus those clips, which live OUTSIDE the repo in a private folder:

    <family-dir>/family-clips.json   {"voice": [...], "classic": [...], "build": [...], "buildNames": [...], "sentence": [...]}
    <family-dir>/sounds/...          the mp3 files, same relative paths as in the repo

Usage:
    make-full-build.py --family DIR --out STAGE_DIR [--zip STAGE.zip] [--pages-zip PAGES.zip]
    make-full-build.py --no-family --out STAGE_DIR [--zip STAGE.zip]

Writes index.html, sw.js (family lists filled in), version.json, manifest.json, sounds/ (repo + family),
vendor/, icons/, images/, and every other file listed in sw.js's precache to STAGE_DIR.
images/ (and icons/, when the offline HTML references them) sit beside vendor/, which is what index.html expects.
The script stops if a precached path is missing from the stage or from a zip it writes.
Nothing here contains family names; the lists come from family-clips.json.
"""
import argparse, json, os, re, shutil, sys, zipfile

SHELL_FILES = ["index.html", "sw.js", "version.json", "manifest.json"]

ap = argparse.ArgumentParser()
ap.add_argument("--repo", default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ap.add_argument("--family", help="private folder with family-clips.json and sounds/")
ap.add_argument("--no-family", action="store_true", help="stage the repo only, with empty family clip lists")
ap.add_argument("--out", required=True)
ap.add_argument("--zip")
ap.add_argument("--pages-zip", help="also write the plain Pages build (no family clips) as a zip")
a = ap.parse_args()

if a.family and a.no_family:
    sys.exit("pass only one of --family and --no-family")
if not a.family and not a.no_family:
    sys.exit("pass --family DIR, or --no-family to stage the repo without family clips")

def strip_js_comments(src):
    out = []
    i = 0
    n = len(src)
    while i < n:
        c = src[i]
        if c in ('"', "'"):
            q = c
            j = i + 1
            while j < n:
                if src[j] == "\\":
                    j += 2
                    continue
                if src[j] == q:
                    j += 1
                    break
                j += 1
            out.append(src[i:j])
            i = j
        elif c == "/" and i + 1 < n and src[i + 1] == "/":
            j = src.find("\n", i)
            if j < 0:
                break
            i = j
        elif c == "/" and i + 1 < n and src[i + 1] == "*":
            j = src.find("*/", i + 2)
            if j < 0:
                sys.exit("unterminated comment in sw.js")
            out.append(" ")
            i = j + 2
        else:
            out.append(c)
            i += 1
    return "".join(out)

def js_string(token):
    if token[0] == '"':
        return json.loads(token)
    return token[1:-1].encode("utf-8").decode("unicode_escape")

def parse_string_array(text):
    strings = []
    for m in re.finditer(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', text):
        strings.append(js_string(m.group(0)))
    leftover = re.sub(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', "", text).strip()
    if leftover.startswith("["):
        leftover = leftover[1:]
    if leftover.endswith("]"):
        leftover = leftover[:-1]
    if leftover.replace(",", "").strip():
        sys.exit("precache list in sw.js is not only strings near: " + text[:80])
    return strings

def matching_bracket(src, open_at):
    if src[open_at] != "[":
        sys.exit("expected [ in sw.js")
    depth = 0
    i = open_at
    n = len(src)
    while i < n:
        c = src[i]
        if c in ('"', "'"):
            q = c
            i += 1
            while i < n:
                if src[i] == "\\":
                    i += 2
                    continue
                if src[i] == q:
                    i += 1
                    break
                i += 1
            continue
        if c == "[":
            depth += 1
        elif c == "]":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    sys.exit("unclosed [ in sw.js")

def precache_setup(text):
    src = strip_js_comments(text)
    m = re.search(r"\nfunction\s+", src)
    return src[:m.start()] if m else src

def family_lists(setup):
    m = re.search(r"FAMILY_CLIPS\s*=\s*(\{.*?\})\s*;", setup, re.S)
    if not m:
        sys.exit("FAMILY_CLIPS not found in sw.js")
    body = m.group(1)
    try:
        obj = json.loads(body)
    except json.JSONDecodeError:
        obj = {}
        for key in ("voice", "classic", "build"):
            km = re.search(r"\b" + key + r"\s*:\s*\[(.*?)\]", body, re.S)
            if not km:
                sys.exit("FAMILY_CLIPS.%s is unreadable in sw.js" % key)
            obj[key] = parse_string_array("[" + km.group(1) + "]")
    return {k: list(obj.get(k) or []) for k in ("voice", "classic", "build")}

def string_lists(setup):
    """Name -> string list, following var NAME = [...] and NAME = NAME.concat([...])."""
    lists = {}
    assign_re = re.compile(r"(?:var\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:\1\.concat\(\s*)?\[")
    pos = 0
    while True:
        m = assign_re.search(setup, pos)
        if not m:
            break
        name = m.group(1)
        arr_start = m.end() - 1
        arr_end = matching_bracket(setup, arr_start)
        pos = arr_end
        after = setup[arr_end:].lstrip()
        if after.startswith(".map"):
            continue
        strings = parse_string_array(setup[arr_start:arr_end])
        if ".concat" in setup[m.start():m.end()]:
            lists.setdefault(name, []).extend(strings)
        else:
            lists[name] = strings
    return lists

def values_before(setup, pos, lists, fam):
    i = pos
    while i > 0 and setup[i - 1].isspace():
        i -= 1
    if i > 0 and setup[i - 1] == "]":
        depth = 0
        k = i - 1
        while k >= 0:
            if setup[k] in ('"', "'"):
                q = setup[k]
                k -= 1
                while k >= 0:
                    if setup[k] == "\\" and k > 0:
                        k -= 2
                        continue
                    if setup[k] == q:
                        k -= 1
                        break
                    k -= 1
                continue
            if setup[k] == "]":
                depth += 1
            elif setup[k] == "[":
                depth -= 1
                if depth == 0:
                    return parse_string_array(setup[k:i])
            k -= 1
        sys.exit("unclosed ] before a precache .map in sw.js")
    tail = setup[:i]
    split = re.search(r"""(['"])((?:\\.|(?!\1).)*)\1\s*\.split\(\s*(['"])\3\s*\)\s*$""", tail)
    if split:
        return list(js_string(split.group(1) + split.group(2) + split.group(1)))
    ident = re.search(r"([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)\s*$", tail)
    if not ident:
        sys.exit("precache .map in sw.js has no list near: " + tail[-80:])
    key = ident.group(1)
    if key.startswith("FAMILY_CLIPS."):
        part = key.split(".", 1)[1]
        if part not in fam:
            sys.exit("precache list not found: " + key)
        return fam[part]
    if key not in lists:
        sys.exit("precache list not found: " + key)
    return lists[key]

def precache_paths(text):
    """Relative URLs in sw.js CORE and OPTIONAL, including paths built from clip keys."""
    setup = precache_setup(text)
    fam = family_lists(setup)
    lists = string_lists(setup)
    paths = []
    map_re = re.compile(
        r"""\.map\s*\(\s*function\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)\s*\)\s*\{\s*return\s+(['"])(.*?)\2\s*\+\s*\1\s*\+\s*(['"])(.*?)\4\s*;\s*\}\s*\)""",
        re.S)
    maps = list(map_re.finditer(setup))
    for raw in re.finditer(r"\.map\s*\(", setup):
        if not any(hit.start() <= raw.start() < hit.end() for hit in maps):
            sys.exit("unreadable precache .map in sw.js near: " + setup[raw.start():raw.start() + 100].replace("\n", " "))
    for hit in maps:
        pre, suf = hit.group(3), hit.group(5)
        for item in values_before(setup, hit.start(), lists, fam):
            paths.append(pre + item + suf)
    for hit in re.finditer(r"""(['"])(\./(?:\\.|[^'"\\])*)\1(?!\s*\+)""", setup):
        paths.append(js_string(hit.group(1) + hit.group(2) + hit.group(1)))
    seen = []
    got = set()
    for url in paths:
        if url not in got:
            got.add(url)
            seen.append(url)
    if not seen:
        sys.exit("no precache paths found in sw.js")
    return seen

def repo_rel(url):
    if url in ("./", ".", "/"):
        return ""
    rel = url[2:] if url.startswith("./") else url
    rel = rel.lstrip("/")
    if not rel or rel.startswith("../") or os.path.isabs(rel):
        sys.exit("precache path is not inside the game folder: " + url)
    return rel.replace("\\", "/")

def local_html_refs(html):
    refs = []
    for raw in re.findall(r"""(?:src|href)\s*=\s*["']([^"']+)["']""", html, re.I):
        ref = raw.split("#", 1)[0].split("?", 1)[0].strip()
        if not ref or ref.startswith(("/", "http:", "https:", "data:", "mailto:", "//")):
            continue
        if ref.startswith("./"):
            ref = ref[2:]
        refs.append(ref.replace("\\", "/"))
    return refs

def top_dir(rel):
    rel = rel.replace("\\", "/")
    if "/" not in rel:
        return None
    top = rel.split("/", 1)[0]
    if top in ("", ".", ".."):
        return None
    return top

def copy_dir(repo, out, name, copied):
    if name in copied:
        return
    src = os.path.join(repo, name)
    if os.path.isdir(src):
        shutil.copytree(src, os.path.join(out, name))
        copied.add(name)

def copy_file(repo, out, rel):
    src = os.path.join(repo, *rel.split("/"))
    if not os.path.isfile(src):
        return False
    dest = os.path.join(out, *rel.split("/"))
    parent = os.path.dirname(dest)
    if parent:
        os.makedirs(parent, exist_ok=True)
    shutil.copy2(src, dest)
    return True

def needed_dirs(html, urls):
    dirs = set()
    for ref in local_html_refs(html):
        top = top_dir(ref)
        if top:
            dirs.add(top)
    for url in urls:
        top = top_dir(repo_rel(url))
        if top:
            dirs.add(top)
    return dirs

def fill(text, obj):
    pat = re.compile(r"/\*FAMILY_CLIPS_BEGIN\*/.*?/\*FAMILY_CLIPS_END\*/", re.S)
    if len(pat.findall(text)) != 1:
        sys.exit("marker not found exactly once")
    return pat.sub(lambda m: "/*FAMILY_CLIPS_BEGIN*/" + json.dumps(obj) + "/*FAMILY_CLIPS_END*/", text)

def stage_has(root, rel):
    if rel == "":
        return os.path.isfile(os.path.join(root, "index.html"))
    return os.path.isfile(os.path.join(root, *rel.split("/")))

def missing_precache(root, urls):
    missing = []
    for url in urls:
        rel = repo_rel(url)
        if not stage_has(root, rel):
            missing.append(url)
    return missing

def fail_missing(kind, missing):
    if missing:
        sys.exit(kind + ":\n" + "\n".join(missing))

def zip_tree(root, dest):
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        for dirpath, _, filenames in os.walk(root):
            for fn in filenames:
                full = os.path.join(dirpath, fn)
                z.write(full, os.path.relpath(full, root).replace(os.sep, "/"))

def zip_named(root, dest, rels):
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED) as z:
        written = set()
        for rel in rels:
            rel = rel.replace("\\", "/")
            full = os.path.join(root, *rel.split("/"))
            if os.path.isdir(full):
                for dirpath, _, filenames in os.walk(full):
                    for fn in filenames:
                        f = os.path.join(dirpath, fn)
                        name = os.path.relpath(f, root).replace(os.sep, "/")
                        if name not in written:
                            z.write(f, name)
                            written.add(name)
            elif os.path.isfile(full) and rel not in written:
                z.write(full, rel)
                written.add(rel)

def zip_names(dest):
    with zipfile.ZipFile(dest) as z:
        return set(z.namelist())

def missing_in_zip(dest, urls):
    names = zip_names(dest)
    missing = []
    for url in urls:
        rel = repo_rel(url)
        if rel == "":
            if "index.html" not in names:
                missing.append(url)
            continue
        if rel not in names:
            missing.append(url)
    return missing

fam = None
if a.family:
    fam = json.load(open(os.path.join(a.family, "family-clips.json")))

repo_sw = open(os.path.join(a.repo, "sw.js")).read()
repo_html = open(os.path.join(a.repo, "index.html")).read()
repo_urls = precache_paths(repo_sw)

if os.path.exists(a.out):
    shutil.rmtree(a.out)
os.makedirs(a.out)
for f in SHELL_FILES:
    shutil.copy2(os.path.join(a.repo, f), os.path.join(a.out, f))

copied_dirs = set()
# sounds/, vendor/, icons/, and images/ are the game folder even when a future precache list forgets one file.
for folder in ("sounds", "vendor", "icons", "images"):
    copy_dir(a.repo, a.out, folder, copied_dirs)
for folder in sorted(needed_dirs(repo_html, repo_urls)):
    copy_dir(a.repo, a.out, folder, copied_dirs)
for url in repo_urls:
    rel = repo_rel(url)
    if rel:
        copy_file(a.repo, a.out, rel)

n = 0
if fam:
    for sub in ("voice", "classic", "build"):
        for k in fam[sub]:
            src = os.path.join(a.family, "sounds", sub, k + ".mp3")
            if not os.path.exists(src):
                sys.exit("missing family clip " + src)
            dest = os.path.join(a.out, "sounds", sub, k + ".mp3")
            parent = os.path.dirname(dest)
            if parent:
                os.makedirs(parent, exist_ok=True)
            shutil.copy2(src, dest)
            n += 1
    p = os.path.join(a.out, "index.html")
    t = open(p).read()
    open(p, "w").write(fill(t, {k: fam[k] for k in ("voice", "classic", "buildNames", "sentence")}))
    p = os.path.join(a.out, "sw.js")
    t = open(p).read()
    open(p, "w").write(fill(t, {k: fam[k] for k in ("voice", "classic", "build")}))

stage_html = open(os.path.join(a.out, "index.html")).read()
stage_urls = precache_paths(open(os.path.join(a.out, "sw.js")).read())
fail_missing("precache paths missing from stage", missing_precache(a.out, stage_urls))
html_missing = [ref for ref in local_html_refs(stage_html) if not stage_has(a.out, ref)]
fail_missing("offline HTML files missing beside vendor/", html_missing)

for folder in ("images", "icons"):
    referenced = any(ref == folder or ref.startswith(folder + "/") for ref in local_html_refs(stage_html))
    precached = any(repo_rel(url).startswith(folder + "/") for url in stage_urls)
    if (referenced or precached) and not os.path.isdir(os.path.join(a.out, folder)):
        sys.exit(folder + "/ is missing from the stage (it belongs beside vendor/)")

label = "full build in" if fam else "repo stage in"
print(label, a.out, "with", n, "family clips;", len(stage_urls), "precache paths;",
      "icons" if os.path.isdir(os.path.join(a.out, "icons")) else "no icons",
      "and images" if os.path.isdir(os.path.join(a.out, "images")) else "and no images")

if a.zip:
    zip_tree(a.out, a.zip)
    fail_missing("precache paths missing from " + a.zip, missing_in_zip(a.zip, stage_urls))
    print("zip", a.zip)
if a.pages_zip:
    pages_rels = list(SHELL_FILES)
    pages_rels.extend(sorted(needed_dirs(repo_html, repo_urls)))
    for url in repo_urls:
        rel = repo_rel(url)
        if rel:
            pages_rels.append(rel)
    zip_named(a.repo, a.pages_zip, pages_rels)
    fail_missing("precache paths missing from " + a.pages_zip, missing_in_zip(a.pages_zip, repo_urls))
    print("pages zip", a.pages_zip)
