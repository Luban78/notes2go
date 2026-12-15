#!/usr/bin/env python3
"""GC10B host tick: call the existing Google Edge Function over local Docker
network only. Service key stays in process memory, never printed or in argv."""
import argparse
import ipaddress
import json
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

def docker(*args):
    return subprocess.check_output(["docker", *args], text=True, timeout=15)

def inspect(cid):
    rows = json.loads(docker("inspect", cid))
    if len(rows) != 1:
        raise RuntimeError("inspect")
    return rows[0]

def endpoint(container):
    fun = inspect(container)
    labels = fun["Config"]["Labels"]
    project = labels.get("com.docker.compose.project")
    if not project or labels.get("com.docker.compose.service") != "functions" or not fun["State"]["Running"]:
        raise RuntimeError("not a running Compose functions container")
    env = dict(x.split("=", 1) for x in fun["Config"]["Env"] if "=" in x)
    key = env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not key or env.get("GOOGLE_REMINDER_GC10B_ENABLED") != "true":
        raise RuntimeError("service key unavailable or pilot disabled")
    url = urllib.parse.urlsplit(env.get("SUPABASE_URL", ""))
    if url.scheme != "http" or url.hostname != "kong" or url.username or url.password or url.port != 8000 or url.path not in ("", "/"):
        raise RuntimeError("unexpected internal SUPABASE_URL (no external fallback)")
    ids = docker("ps", "-q", "--filter", "label=com.docker.compose.project="+project,
                 "--filter", "label=com.docker.compose.service=kong").split()
    if len(ids) != 1:
        raise RuntimeError("expected exactly one running Kong service")
    kong = inspect(ids[0])
    common = set(fun["NetworkSettings"]["Networks"]) & set(kong["NetworkSettings"]["Networks"])
    candidates = []
    for network in common:
        info = kong["NetworkSettings"]["Networks"][network]
        if "kong" in (info.get("Aliases") or []):
            ip = ipaddress.ip_address(info["IPAddress"])
            if ip.version == 4 and ip.is_private and not ip.is_loopback:
                candidates.append(str(ip))
    if len(set(candidates)) != 1:
        raise RuntimeError("could not identify unique private Kong IPv4")
    return "http://"+candidates[0]+":8000/functions/v1/lubanote-google-calendar", key

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--functions-container", required=True)
    args = parser.parse_args()
    try:
        url, key = endpoint(args.functions_container)
        request = urllib.request.Request(url, data=b'{"action":"gc10bTick"}',
            headers={"Authorization":"Bearer "+key, "apikey":key, "Content-Type":"application/json"},
            method="POST")
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(request, timeout=75) as response:
                result = json.loads(response.read(8192))
        except urllib.error.HTTPError as error:
            result = json.loads(error.read(8192))
            if not isinstance(result, dict):
                raise RuntimeError("tick HTTP error")
        if not isinstance(result, dict):
            raise RuntimeError("invalid response")
        # No keys, URLs, account IDs, meeting titles or response bodies in logs.
        safe = {k:result[k] for k in ("ok","busy","scanned","failed","remaining")
                if k in result and isinstance(result[k], (bool,int))}
        print(json.dumps(safe, separators=(",",":")))
        return 0 if result.get("ok") is True else 1
    except Exception as error:
        print("GC10B tick failed: "+type(error).__name__, file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
