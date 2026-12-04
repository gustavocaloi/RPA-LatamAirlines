#!/usr/bin/env bash
set -euo pipefail

SCRIPT_PATH="${BASH_SOURCE[0]:-$0}"
SCRIPT_DIR="$(cd -- "$(dirname -- "${SCRIPT_PATH}")" && pwd)"
PROJECT_DIR="$(cd -- "${SCRIPT_DIR}/.." && pwd)"

GIT_REMOTE="${GIT_REMOTE:-origin}"
GIT_BRANCH="${GIT_BRANCH:-main}"
HISTORICO_IMAGE="${HISTORICO_IMAGE:-busca-aereo-historico:latest}"
HISTORICO_DOCKERFILE="${HISTORICO_DOCKERFILE:-Dockerfile.historico}"
# Substring do nome do servico Swarm/Portainer.
# No Portainer costuma ser algo como rpa-latamairlines_historico.
HISTORICO_SERVICE_FILTER="${HISTORICO_SERVICE_FILTER:-historico}"
FORCE_REBUILD="${FORCE_REBUILD:-0}"

log() {
  echo "[update] $*"
}

cd "${PROJECT_DIR}"

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  log "diretorio nao e um repositorio git: ${PROJECT_DIR}"
  exit 1
fi

OLD_HEAD="$(git rev-parse HEAD)"
log "HEAD atual: ${OLD_HEAD}"
log "Buscando ${GIT_REMOTE}/${GIT_BRANCH}"

git fetch "${GIT_REMOTE}" "${GIT_BRANCH}"
git merge --ff-only "${GIT_REMOTE}/${GIT_BRANCH}"

NEW_HEAD="$(git rev-parse HEAD)"

if [[ "${OLD_HEAD}" == "${NEW_HEAD}" && "${FORCE_REBUILD}" != "1" ]]; then
  log "Sem atualizacao em ${GIT_REMOTE}/${GIT_BRANCH}; nada a reconstruir."
  exit 0
fi

if [[ "${OLD_HEAD}" != "${NEW_HEAD}" ]]; then
  log "Atualizado: ${OLD_HEAD} -> ${NEW_HEAD}"
else
  log "FORCE_REBUILD=1; reconstruindo mesmo sem mudanca de commit."
fi

if [[ ! -f "${PROJECT_DIR}/${HISTORICO_DOCKERFILE}" ]]; then
  log "Dockerfile nao encontrado: ${PROJECT_DIR}/${HISTORICO_DOCKERFILE}"
  exit 1
fi

log "Build da imagem ${HISTORICO_IMAGE}"
docker build -t "${HISTORICO_IMAGE}" -f "${HISTORICO_DOCKERFILE}" "${PROJECT_DIR}"

# docker service ls --filter name=... usa prefixo; aqui buscamos substring.
mapfile -t MATCHED_SERVICES < <(
  docker service ls --format '{{.ID}} {{.Name}}' \
    | awk -v needle="${HISTORICO_SERVICE_FILTER}" 'index($2, needle) { print $1 " " $2 }'
)
SERVICE_COUNT="${#MATCHED_SERVICES[@]}"

if [[ "${SERVICE_COUNT}" -eq 0 ]]; then
  log "Nenhum servico Swarm contendo '${HISTORICO_SERVICE_FILTER}' no nome."
  log "Imagem pronta; faca o deploy/update no Portainer se ainda nao existir stack."
  docker service ls
  exit 0
fi

if [[ "${SERVICE_COUNT}" -gt 1 ]]; then
  log "Mais de um servico bateu no filtro '${HISTORICO_SERVICE_FILTER}':"
  printf '  %s\n' "${MATCHED_SERVICES[@]}"
  log "Defina HISTORICO_SERVICE_FILTER com um trecho unico do nome e rode de novo."
  exit 1
fi

SERVICE_ID="${MATCHED_SERVICES[0]%% *}"
SERVICE_NAME="${MATCHED_SERVICES[0]#* }"
log "Atualizando servico ${SERVICE_NAME} com ${HISTORICO_IMAGE}"
docker service update --force --image "${HISTORICO_IMAGE}" "${SERVICE_ID}"
log "Concluido."
