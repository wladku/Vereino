#!/bin/sh
# Alias kept while the Railway project runs (VPS spec DD-H07, `BACKWARD_COMPATIBILITY.md` §7): Railway still calls
# this path. The script is `vereino-predeploy.sh`; this alias is deleted with the Railway project (spec phase 5).
exec sh "$(dirname "$0")/vereino-predeploy.sh" "$@"
