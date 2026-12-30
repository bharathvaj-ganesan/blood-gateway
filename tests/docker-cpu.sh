#!/bin/sh
# Runs the gateway of a container image on an emulated older processor, because the image is built on a
# newer one: a Raspberry Pi 4, or an Intel server of 2008 without AVX. An instruction that the
# processor doesn't have ends the program. Needs Docker with BuildKit.
#   sh tests/docker-cpu.sh IMAGE
set -eu
[ "$#" = 1 ] || { sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//p;}' "$0"; exit 2; }
name=bgw-cpu-$$
trap 'docker rm -f "$name" > /dev/null 2>&1 || true; docker rmi -f "$name" > /dev/null 2>&1 || true' EXIT

docker build -q -t "$name" --build-arg "IMAGE=$1" - << 'END' > /dev/null
ARG IMAGE
FROM ${IMAGE} AS gateway
FROM debian:13-slim
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends qemu-user wget > /dev/null
COPY --from=gateway / /image
END

docker run --rm -i --name "$name" -e GATEWAY_ADDR=127.0.0.1:8080 -e GATEWAY_DB=/tmp/test.db \
  -e GATEWAY_SECRET_KEY=only-for-this-test-thrown-away-after-it "$name" sh -eu << 'END'
machine=$(uname -m)
case $machine in
  x86_64) cpu=Nehalem ;;
  aarch64) cpu=cortex-a72 ;;
  *) echo "no processor to try for $machine" >&2; exit 1 ;;
esac
gateway="qemu-$machine -cpu $cpu -L /image /image/usr/local/bin/blood-gateway"
$gateway version
$gateway users create boss --role admin 2> /dev/null > /tmp/password
$gateway serve 2> /tmp/log & server=$!
n=0
until wget -q -O /dev/null http://127.0.0.1:8080/health 2> /dev/null; do
  n=$((n + 1)); [ "$n" -lt 100 ] || { cat /tmp/log; exit 1; }
  sleep 0.2
done
# A list of prices fetched over TLS uses the encryption too, if the internet is there.
sleep 5
wget -S -O /dev/null --max-redirect=0 --header 'Sec-Fetch-Site: same-origin' \
  --post-data "username=boss&password=$(cat /tmp/password)" http://127.0.0.1:8080/backstage/login 2>&1 |
  grep -q 'bgw_session=' || { echo "the admin cannot sign in"; cat /tmp/log; exit 1; }
kill "$server"
wait "$server" || { echo "it didn't stop cleanly"; cat /tmp/log; exit 1; }
cat /tmp/log
echo "ok: runs on $cpu"
END
