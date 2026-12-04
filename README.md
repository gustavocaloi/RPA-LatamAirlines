# Automacao LATAM em Python

Automacao com Playwright Python para consultar tarifas da LATAM com base em [voos.csv](/Users/gustavocaloi/Documents/dev/busca-aereo/voos.csv), gravar os resultados em [resultado_voos.csv](/Users/gustavocaloi/Documents/dev/busca-aereo/resultado_voos.csv) e atualizar [resumo_resultado.txt](/Users/gustavocaloi/Documents/dev/busca-aereo/resumo_resultado.txt).

## Saida

Cada execucao adiciona novas linhas no CSV de resultado, sem apagar o historico:

```csv
data_hora_processamento,origem,destino,data_voo,menor_preco
2026-04-18 23:14:25 -0300,SJP,SAO,19/10/2026,238.30
2026-04-18 23:14:25 -0300,SAO,SJP,23/10/2026,235.54
```

## Execucao local

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
./scripts/executar_processamento_e_resumo.sh
```

Esse script faz as duas etapas:
- processa a consulta na LATAM e adiciona novas linhas em [resultado_voos.csv](/Users/gustavocaloi/Documents/dev/busca-aereo/resultado_voos.csv)
- atualiza o resumo em [resumo_resultado.txt](/Users/gustavocaloi/Documents/dev/busca-aereo/resumo_resultado.txt)

Se quiser rodar cada etapa separadamente:

```bash
python scripts/processar_voos_latam.py
python scripts/resumir_resultado.py
```

Opcoes uteis:

```bash
python scripts/processar_voos_latam.py --headed
python scripts/processar_voos_latam.py --profile-dir /tmp/latam-profile
python scripts/processar_voos_latam.py --browser-channel ''
python scripts/processar_voos_latam.py --use-home-searchbox --headed
```

Por padrao, o processamento consulta direto o endpoint de calendario da LATAM e nao abre a home do site. Use
`--use-home-searchbox` apenas para diagnostico, quando quiser ver o preenchimento do buscador no navegador.

## Crontab no servidor

Para agendar o processamento a partir de um clone do repositorio (sem Docker), use o runner
`./scripts/executar_processamento_e_resumo.sh`. Ele processa a LATAM, atualiza
`resumo_resultado.txt` e gera `resumo_ofertas.txt`.

### Setup unico

```bash
git clone https://github.com/gustavocaloi/RPA-LatamAirlines.git /opt/busca-aereo
cd /opt/busca-aereo
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
playwright install chromium
# Em Linux sem interface grafica, se faltar dependencia do sistema:
# playwright install-deps chromium
mkdir -p logs
chmod +x scripts/executar_processamento_e_resumo.sh
```

Confirme uma execucao manual antes de colocar no cron. Em servidor headless, force o Chromium do Playwright:

```bash
PLAYWRIGHT_BROWSER_CHANNEL='' ./scripts/executar_processamento_e_resumo.sh
```

O default `chrome` so faz sentido se o Chrome do sistema estiver instalado.

### Entrada na crontab

Exemplo a cada hora, com log e trava (`flock`) para nao sobrepor execucoes longas:

```cron
0 * * * * flock -n /tmp/busca-aereo.lock -c 'cd /opt/busca-aereo && PLAYWRIGHT_BROWSER_CHANNEL="" ./scripts/executar_processamento_e_resumo.sh' >> /opt/busca-aereo/logs/cron.log 2>&1
```

Variaveis opcionais se quiser paths customizados:

```cron
0 * * * * flock -n /tmp/busca-aereo.lock -c 'cd /opt/busca-aereo && INPUT_CSV=/opt/busca-aereo/voos.csv OUTPUT_CSV=/opt/busca-aereo/resultado_voos.csv PROFILE_DIR=/opt/busca-aereo/.playwright-profile PLAYWRIGHT_BROWSER_CHANNEL="" ./scripts/executar_processamento_e_resumo.sh' >> /opt/busca-aereo/logs/cron.log 2>&1
```

### Requisitos no ambiente do cron

- `cd` no diretorio do repo (o runner resolve paths relativos ao projeto)
- `.venv` instalado (o script usa `.venv/bin/python` automaticamente)
- navegador Playwright instalado
- `voos.csv` presente
- permissao de escrita em `resultado_voos.csv`, resumos e `.playwright-profile`
- rede de saida para a API de calendario da LATAM

Se preferir nao usar crontab, o Docker Compose / Swarm ja rodam em loop horario via `scripts/run_hourly.sh`.

## Docker

Build da imagem:

```bash
docker build -t busca-aereo:latest .
```

Execucao simples em loop de 1 hora:

```bash
mkdir -p ./swarm-data/playwright-profile
cp voos.csv ./swarm-data/voos.csv
docker run --rm \
  -e INTERVAL_SECONDS=3600 \
  -e INPUT_CSV=/data/voos.csv \
  -e OUTPUT_CSV=/data/resultado_voos.csv \
  -e SUMMARY_OUTPUT=/data/resumo_resultado.txt \
  -e PROFILE_DIR=/data/playwright-profile \
  -e PLAYWRIGHT_BROWSER_CHANNEL='' \
  -v "$PWD/swarm-data:/data" \
  busca-aereo:latest
```

## Consulta de historico

O modulo `scripts/servir_historico.py` sobe uma pagina HTTP que consulta `resultado_voos.csv`
a cada busca (origem, destino e intervalo de datas). Nao usa navegador nem interface grafica
no servidor: e um HTTP server simples servindo `web/index.html`.

### Local

```bash
.venv/bin/python scripts/servir_historico.py --host 127.0.0.1 --port 8765
```

Abra `http://127.0.0.1:8765`. Por padrao le `resultado_voos.csv` do projeto
(ou o path em `OUTPUT_CSV` / `--input`).

### Docker / Compose / Swarm

O servico `historico` esta no `docker-compose.yml` e no `docker-stack.yml`:

- imagem: `busca-aereo-historico:latest` (`Dockerfile.historico`)
- porta publicada: `8765`
- le o mesmo `resultado_voos.csv` gerado pelo processamento (`OUTPUT_CSV=/data/resultado_voos.csv`)

No Compose local a porta fica em `127.0.0.1:8765`. No Swarm/Portainer fica publicada na
porta `8765` do no (modo ingress).

## Docker Compose

Prepare o volume local:

```bash
mkdir -p ./swarm-data/playwright-profile
cp voos.csv ./swarm-data/voos.csv
touch ./swarm-data/resultado_voos.csv
touch ./swarm-data/resumo_resultado.txt
```

Suba com (sobe `busca-aereo` + `historico`):

```bash
docker compose up -d --build
```

Historico: `http://127.0.0.1:8765`

Comandos uteis:

```bash
docker compose logs -f
docker compose down
```

## Docker Swarm / Portainer

O Swarm nao tem agendamento horario nativo. O servico `busca-aereo` fica em execucao
continua, consulta, espera `3600` segundos e executa novamente. O servico `historico`
fica sempre no ar servindo a UI de consulta na porta `8765`. Nenhum dos dois precisa de
interface grafica no host.

Prepare um diretorio persistente no host:

```bash
mkdir -p /opt/busca-aereo-data/playwright-profile
cp voos.csv /opt/busca-aereo-data/voos.csv
touch /opt/busca-aereo-data/resultado_voos.csv
touch /opt/busca-aereo-data/resumo_resultado.txt
```

Build e deploy:

```bash
docker build -t busca-aereo:latest .
docker build -t busca-aereo-historico:latest -f Dockerfile.historico .
export BUSCA_AEREO_DATA_DIR=/opt/busca-aereo-data
docker stack deploy -c docker-stack.yml busca-aereo
```

No Portainer: use o mesmo `docker-stack.yml`, com a variavel `BUSCA_AEREO_DATA_DIR`
apontando para o diretorio persistente do no, e as imagens `busca-aereo:latest` e
`busca-aereo-historico:latest` disponiveis no cluster.

Historico: `http://<IP-DO-NO>:8765`

Comandos uteis:

```bash
docker service ls
docker service logs -f busca-aereo_busca-aereo
docker service logs -f busca-aereo_historico
docker stack rm busca-aereo
```

## Observacoes

- Em container, o processamento usa o Chromium embutido da imagem Playwright por padrao (headless).
- O perfil persistente do navegador fica em `/data/playwright-profile` no container.
- O modulo de historico nao abre browser: so le o CSV e responde HTTP na porta `8765`.
- O site da LATAM usa protecao anti-bot. Em ambiente containerizado, a chance de bloqueio pode ser maior do que em execucao local.
