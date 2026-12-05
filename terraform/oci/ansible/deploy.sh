#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ansible
ANSIBLE_LOCALHOST_WARNING=false ansible-playbook -i localhost, -c local /opt/atipax-bootstrap/atipax.yml --extra-vars @/opt/atipax-bootstrap/vars.json
