#!/bin/sh
# Checks the GitHub workflows: actions pinned by commit hash, every job on
# ubuntu-latest, and a top-level read-only `permissions` block. A job may ask for
# more in its own `permissions` block, but never `write-all`.
set -u

cd "$(dirname "$0")/.." || exit 1
dir=.github/workflows

if [ ! -d "$dir" ]; then
  echo "check-workflows: $dir/ is missing. Add the workflow files there." >&2
  exit 1
fi

found=0
failed=0
for file in "$dir"/*.yml "$dir"/*.yaml; do
  [ -f "$file" ] || continue
  found=1
  awk -v file="$file" -v quote="'" '
    function fail(line, message) {
      printf "%s:%d: %s\n", file, line, message
      bad = 1
    }
    # The value after "key:", without its comment and quotes.
    function value(text, key) {
      sub(".*" key ":[ \t]*", "", text)
      sub(/[ \t]+#.*$/, "", text)
      sub(/[ \t,}]+$/, "", text)
      gsub("[\"" quote "]", "", text)
      return text
    }
    function end_job() {
      if (job != "" && !runner) {
        fail(job_line, "job \"" job "\" needs `runs-on: ubuntu-latest`.")
      }
      job = ""
    }

    /^[ \t]*(#|$)/ { next }

    /(^|[ \t{,])uses:/ {
      ref = value($0, "uses")
      hash = ref
      sub(/^[^@]*@/, "", hash)
      if (index(ref, "@") == 0 || length(hash) != 40 || hash ~ /[^0-9a-f]/) {
        fail(NR, "\"" ref "\" is not pinned. Use owner/repo@<40-character commit hash> # v<version>.")
      } else if ($0 !~ ("@" hash "[\"" quote "]?[ \t]+# v[0-9]+([.][0-9]+)*[ \t]*$")) {
        fail(NR, "\"" ref "\" has no version comment. End the line with # v<version>.")
      }
    }

    $1 == "permissions:" && value($0, "permissions") == "write-all" {
      fail(NR, "`write-all` is not allowed. List only the scopes the job needs.")
    }

    {
      match($0, /^ */)
      indent = RLENGTH
    }

    indent == 0 {
      end_job()
      in_jobs = ($0 ~ /^jobs:[ \t]*(#.*)?$/)
      in_permissions = ($0 ~ /^permissions:[ \t]*(#.*)?$/)
      job_indent = 0
      next
    }

    in_permissions {
      scope = $1
      sub(/:.*/, "", scope)
      access = value($0, scope)
      if (access == "write") {
        fail(NR, "top-level `" scope ": write` is not allowed. Set it in the permissions of the job that needs it.")
      }
      if (scope == "contents" && access == "read") read_only = 1
    }

    in_jobs {
      if (job_indent == 0) job_indent = indent
      if (indent == job_indent) {
        end_job()
        job = $1
        sub(/:.*/, "", job)
        job_line = NR
        runner = 0
        key_indent = 0
        jobs++
        next
      }
      if (key_indent == 0) key_indent = indent
      if (indent == key_indent && $1 == "runs-on:" && value($0, "runs-on") == "ubuntu-latest") {
        runner = 1
      }
    }

    END {
      end_job()
      if (!jobs) fail(NR, "no jobs found. Add a `jobs:` block.")
      if (!read_only) fail(1, "needs a top-level `permissions:` block with `contents: read`.")
      exit bad
    }
  ' "$file" || failed=1
done

if [ "$found" -eq 0 ]; then
  echo "check-workflows: no .yml or .yaml files in $dir/. Add the workflow files there." >&2
  exit 1
fi
if [ "$failed" -ne 0 ]; then
  echo "check-workflows: failed." >&2
  exit 1
fi
echo "check-workflows: ok"
