#!/usr/bin/env bash
# Version: 1.0252
# 36-setup-pupikes-lock-relay.sh — вдига СЪРВЪРНАТА част на Pupikes-Club-Manager: relay услугата
# kcy-pupikes-lock-relay (private/pupikes-lock/relay/relay.cjs, node ws :7712) + nginx /lock/ (wss).
# Това е LockServer без Electron: клиентските агенти по машините се връзват тук (вграден адрес →
# zero-touch за МНОГО машини), а операторският GUI се връзва като КОНТРОЛНА връзка (control-hello).
# Самостоятелно — не пипа други услуги. База: един JSON файл в data/ (оцелява обновяване).
#   sudo $0            → инсталира/обновява + рестартира
#   sudo $0 --status   → само статус
set -e
RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[1;33m'; CYAN=$'\033[0;36m'; NC=$'\033[0m'
APP_NAME="pupikes-lock"; SVC="kcy-pupikes-lock-relay"
PROJECT_DIR="/var/www/kcy-ecosystem"; PRIVATE_DIR="$PROJECT_DIR/private"
GLOBAL_ENV="$PRIVATE_DIR/configs/.env"; APP_DIR="$PRIVATE_DIR/$APP_NAME"
PORT_KEY="PUPIKES_LOCK_RELAY_PORT"; PORT_DEFAULT="7712"
NGINX_INC_DIR="/etc/nginx/kcy-apps"; NGINX_INC="$NGINX_INC_DIR/pupikes-lock.conf"
LOG_DIR="/var/log/kcy-ecosystem"; SVC_USER="kcy-eco3"; SVC_GROUP="kcy"
DATA_DIR="$APP_DIR/data"
STATUS_ONLY=false; for arg in "$@"; do case $arg in --status) STATUS_ONLY=true ;; esac; done
[ "$EUID" -ne 0 ] && echo -e "${RED}ERROR: пусни със sudo: sudo $0 $*${NC}" && exit 1
read_env() { grep "^$1=" "$GLOBAL_ENV" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' | tr -d "\r" | xargs; }
PORT=$(read_env "$PORT_KEY"); PORT="${PORT:-$PORT_DEFAULT}"
show_status() {
  echo -e "\n${CYAN}── Статус: ${SVC} ──${NC}"
  echo -e "  systemctl: $(systemctl is-active ${SVC}.service 2>/dev/null || echo n/a) / $(systemctl is-enabled ${SVC}.service 2>/dev/null || echo n/a)"
  echo -e "  Порт (ws): ${PORT}"
  echo -e "  nginx include: $([ -f "$NGINX_INC" ] && echo "$NGINX_INC ✓" || echo "липсва")"
  echo -e "  Активен в nginx: $(nginx -T 2>/dev/null | grep -q 'kcy-apps/pupikes-lock' && echo да || echo "НЕ (пусни опция 2 веднъж)")"
}
if [ "$STATUS_ONLY" = true ]; then show_status; exit 0; fi
echo -e "\n${CYAN}════════════════════════════════════════${NC}"
echo -e "${CYAN}  Setup услуга: ${SVC}  (Pupikes-Club-Manager — relay за агентите)${NC}"
echo -e "${CYAN}════════════════════════════════════════${NC}"
# Файловете идват от STAGING (качени с деплой опция 4) → живата папка. ПАЗИМ data/ + node_modules.
STAGE_DIR="/var/www/deploy/private/$APP_NAME"
if [ -f "$STAGE_DIR/relay/relay.cjs" ]; then
  mkdir -p "$APP_DIR"
  KEEP="$(mktemp -d)"
  [ -d "$APP_DIR/data" ] && cp -a "$APP_DIR/data" "$KEEP/data" 2>/dev/null || true
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name 'node_modules' -exec rm -rf {} + 2>/dev/null || true
  cp -rf "$STAGE_DIR"/relay "$STAGE_DIR"/master "$STAGE_DIR"/client "$STAGE_DIR"/shared "$STAGE_DIR"/package.json "$APP_DIR"/ 2>/dev/null
  [ -d "$KEEP/data" ] && { rm -rf "$APP_DIR/data"; cp -a "$KEEP/data" "$APP_DIR/data" 2>/dev/null || true; }
  rm -rf "$KEEP"; rm -rf "$STAGE_DIR" 2>/dev/null || true
  echo -e "  ${CYAN}staging → $APP_DIR (чисто обновено; данните запазени)${NC}"
fi
[ -f "$APP_DIR/relay/relay.cjs" ] || { echo -e "${RED}✗ $APP_DIR/relay/relay.cjs липсва — качи проекта първо (деплой опция 4)${NC}"; exit 1; }
echo -e "${GREEN}[1/3] npm install (ws)...${NC}"
( cd "$APP_DIR" && npm install --omit=dev --no-audit --no-fund 2>&1 | tail -3 ) || echo -e "  ${YELLOW}! npm install даде грешка — провери ръчно${NC}"
if ! id "$SVC_USER" &>/dev/null; then echo -e "${YELLOW}  ! Потребител $SVC_USER липсва → root${NC}"; SVC_USER="root"; fi
getent group "$SVC_GROUP" >/dev/null || SVC_GROUP="$SVC_USER"
mkdir -p "$LOG_DIR" "$NGINX_INC_DIR" "$DATA_DIR"
chown -R root:"$SVC_GROUP" "$APP_DIR" 2>/dev/null || true; chmod -R a+rX "$APP_DIR"
chown -R "$SVC_USER":"$SVC_GROUP" "$DATA_DIR" 2>/dev/null || true; chmod -R u+rwX "$DATA_DIR"
# Парола на оператора: САМО от общия private/configs/.env (PUPIKES_LOCK_OPERATOR_PASSWORD), като другите услуги.
# Точка 99.2 я подава от локалния .env във временен файл → вписваме я в .env на сървъра и трием файла.
PW_KEY="PUPIKES_LOCK_OPERATOR_PASSWORD"; PW_IN="/var/www/deploy/.lock-operator"
if [ -f "$PW_IN" ] && [ ! -L "$PW_IN" ]; then
  if [ -f "$GLOBAL_ENV" ] && grep -qE "^${PW_KEY}=." "$PW_IN"; then
    _tmp="$(mktemp)"
    { grep -v "^${PW_KEY}=" "$GLOBAL_ENV" || true; grep "^${PW_KEY}=" "$PW_IN" | tail -1; } > "$_tmp"
    cat "$_tmp" > "$GLOBAL_ENV"   # cat > пази собственика и правата на .env
    rm -f "$_tmp"
  fi
  rm -f "$PW_IN"
fi
OP_PW="$(read_env "$PW_KEY" || true)"
if [ "${#OP_PW}" -ge 12 ]; then echo -e "  ${GREEN}✓ парола на оператора: от .env${NC}"
else echo -e "  ${YELLOW}! ${PW_KEY} липсва в .env или е под 12 знака → отдалеченото управление е ИЗКЛЮЧЕНО${NC}"; fi
rm -f /etc/kcy/pupikes-lock.env; rmdir /etc/kcy 2>/dev/null || true   # старото отделно копие на паролата
ENVFILE_LINE=""; [ -f "$GLOBAL_ENV" ] && ENVFILE_LINE="EnvironmentFile=-${GLOBAL_ENV}"
echo -e "${GREEN}[2/3] systemd услуга ${SVC} (ws порт ${PORT})...${NC}"
cat > /etc/systemd/system/${SVC}.service << SVCEOF
[Unit]
Description=KCY Pupikes-Club-Manager relay (headless LockServer: агенти + операторски контрол)
After=network.target
[Service]
Type=simple
User=${SVC_USER}
Group=${SVC_GROUP}
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=PL_RELAY_PORT=${PORT}
Environment=PL_RELAY_DATA=${DATA_DIR}/relay.json
${ENVFILE_LINE}
ExecStart=/usr/bin/node relay/relay.cjs
Restart=always
RestartSec=10
StandardOutput=journal
StandardError=journal
SyslogIdentifier=${SVC}
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=${DATA_DIR} ${LOG_DIR}
[Install]
WantedBy=multi-user.target
SVCEOF
systemctl daemon-reload; systemctl enable ${SVC}.service 2>/dev/null || true; systemctl restart ${SVC}.service 2>/dev/null || true
sleep 2
if systemctl is-active --quiet ${SVC}.service; then echo -e "  ${GREEN}✓ ${SVC} работи (ws порт ${PORT})${NC}"; else echo -e "  ${RED}✗ ${SVC} не тръгна: journalctl -u ${SVC} -n 30${NC}"; journalctl -u ${SVC} -n 15 --no-pager 2>/dev/null || true; fi
echo -e "${GREEN}[3/3] nginx include ${NGINX_INC} (wss /lock/)...${NC}"
cat > "$NGINX_INC" << NGXEOF
# kcy-pupikes-lock relay — агентите/операторът се връзват на wss://<домейн>/lock/ (авто-генериран).
location ^~ /lock/ {
    proxy_pass http://127.0.0.1:${PORT}/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_read_timeout 86400;
}
NGXEOF
echo -e "  ${GREEN}✓ Записан: ${NGINX_INC}${NC}"
if nginx -t 2>/dev/null; then systemctl reload nginx; echo -e "  ${GREEN}✓ nginx презаредил${NC}"; else echo -e "  ${RED}✗ nginx -t се провали — махам include-а${NC}"; rm -f "$NGINX_INC"; nginx -t 2>/dev/null && systemctl reload nginx; fi
nginx -T 2>/dev/null | grep -q 'kcy-apps/pupikes-lock' && echo -e "  ${GREEN}✓ Маршрутът е активен в nginx${NC}" || echo -e "  ${YELLOW}  ! include директивата още не е в основния конфиг — пусни ВЕДНЪЖ опция 2.${NC}"
show_status
echo -e "\n${GREEN}  Готово: ${SVC}. Агентите/операторът: wss://${MAIN_DOMAIN:-<домейн>}/lock/${NC}"
