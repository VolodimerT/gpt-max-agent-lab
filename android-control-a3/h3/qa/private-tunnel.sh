#!/bin/sh
# Run on the Android SSH client. The existing H1 server stays on host loopback.
set -eu
if [ "$#" != 5 ]; then
    echo 'usage: private-tunnel.sh user@lab-host ssh-port hub-port known_hosts private-identity' >&2
    exit 2
fi
case "$1" in -*|*/*|'') exit 2;; esac
for port in "$2" "$3"; do
    case "$port" in ''|*[!0-9]*) exit 2;; esac
    [ "$port" -ge 1 ] && [ "$port" -le 65535 ] || exit 2
done
exec ssh -F /dev/null -NT -p "$2" -i "$5" -o IdentitiesOnly=yes -o BatchMode=yes \
    -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$4" -o GlobalKnownHostsFile=/dev/null \
    -o ExitOnForwardFailure=yes -o ForwardAgent=no -o ServerAliveInterval=15 \
    -L "127.0.0.1:8443:127.0.0.1:$3" "$1"
