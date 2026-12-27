#!/bin/bash
# Version: 1.0253
##############################################################################
# KCY Ecosystem - Limited sudo за deploy потребителя
#
# Дава на 'deploy' user-а правото да изпълнява САМО следните неща със sudo
# (без парола, без други повишения):
#
#   • 05-server-install.sh / 06-setup-wizard.sh / 07-setup-database.sh /
#     08-setup-domain.sh — install и setup скриптове
#   • systemctl restart/reload/status за kcy-chat, kcy-eco3, nginx
#
# deploy НЕ може да run-не sudo с други команди (не може sudo rm, sudo cat,
# не може general shell escalation).
#
# Usage: sudo bash 03-kcy-admin-sudo.sh
#
# ⚠ SECURITY WARNING ⚠
# Тъй като /var/www/deploy/deploy-scripts/ е owned от 'deploy' (за да може
# 04-deploy.sh да качва нови версии), теоретично deploy може да замени
# 05-server-install.sh с малициозно съдържание и да го run-не със sudo →
# root escalation.
#
# Това е приемлив trade-off за single-developer setup (твоя случай).
# За multi-tenant production setup препоръчвам install скриптовете да са
# в root-owned директория (напр. /opt/kcy/scripts/) и deploy да ги копира
# там при upload (тогава root проверява чексуми и т.н.).
##############################################################################

set -e

if [ "$EUID" -ne 0 ]; then
    echo "ERROR: този скрипт трябва да се run-не като root"
    echo "       sudo bash $0"
    exit 1
fi

# Проверка че deploy user-ът съществува
if ! id "deploy" &>/dev/null; then
    echo "ERROR: user 'deploy' не съществува"
    echo "       Първо пусни опция 1 (Bootstrap нов сървър) за да го създаде"
    exit 1
fi

SUDOERS_FILE="/etc/sudoers.d/kcy-deploy"
TMP_FILE="$(mktemp)"
trap "rm -f $TMP_FILE" EXIT

echo "KCY Ecosystem - Limited sudo за 'deploy'"
echo "========================================"
echo ""

# Записва sudoers entry във временен файл
cat > "$TMP_FILE" << 'SUDOERS_EOF'
# KCY Ecosystem — limited sudo за deploy потребителя
# Файлът е управляван от 03-kcy-admin-sudo.sh — не редактирай ръчно.

# Install / setup скриптове - приема и двата начина на извикване:
#   sudo /path/to/script.sh     (директно, ако е executable)
#   sudo bash /path/to/script.sh (с bash prefix - често по навик)
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/05-server-install.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/05-server-install.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/05-server-install.sh

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/06-setup-wizard.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/06-setup-wizard.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/06-setup-wizard.sh

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/07-setup-database.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/07-setup-database.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/07-setup-database.sh

# 11-setup-tailscale.sh — пуска Tailscale на сървъра (точка 15)
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/11-setup-tailscale.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/11-setup-tailscale.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/11-setup-tailscale.sh

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/08-setup-domain.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/08-setup-domain.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/08-setup-domain.sh

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/09-server-prepare-DEPRECATED.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/09-server-prepare-DEPRECATED.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/09-server-prepare-DEPRECATED.sh

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/03-kcy-admin-sudo.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/03-kcy-admin-sudo.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/03-kcy-admin-sudo.sh
deploy ALL=(root) NOPASSWD: /var/www/kcy-ecosystem/deploy-scripts/server/03-kcy-admin-sudo.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/kcy-ecosystem/deploy-scripts/server/03-kcy-admin-sudo.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/kcy-ecosystem/deploy-scripts/server/03-kcy-admin-sudo.sh

# Леки трансфери (sync само сорс / само асети) — overlay, без full install.
# Пускат се от STAGING (/var/www/deploy) — същия път като 05-server-install.sh.
# deploy owns /var/www/deploy и сам разархивира deploy-scripts там преди да викне скрипта.
# Завършващото "" = позволено с КАКВИТО И ДА Е аргументи (пътя до архива).
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/14-sync-source.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/14-sync-source.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/14-sync-source.sh *

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/15-sync-assets.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/15-sync-assets.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/15-sync-assets.sh *

# 17-sync-apps.sh — прехвърля приложенията (apk/: каталог + инсталационни файлове) към
# /var/www/html/apk. Приема архива като аргумент (*). И двата пътя (deploy staging + проекта).
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/17-sync-apps.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/17-sync-apps.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/17-sync-apps.sh *
deploy ALL=(root) NOPASSWD: /var/www/kcy-ecosystem/deploy-scripts/server/17-sync-apps.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/kcy-ecosystem/deploy-scripts/server/17-sync-apps.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/kcy-ecosystem/deploy-scripts/server/17-sync-apps.sh *

# Нови приложения — setup на отделните PostgreSQL бази (House-Look-Book / WhereNoBiz).
# 16 приема аргумент (houselookbook|wherenobiz|all [--reset]); 17 е без аргумент (или --reset).
# Затова има и bare форма (без аргумент), и форма с "*" (с аргументи).
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/16-setup-app-databases.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/16-setup-app-databases.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/16-setup-app-databases.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/16-setup-app-databases.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/16-setup-app-databases.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/16-setup-app-databases.sh *

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/17-setup-wherenobiz-database.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/17-setup-wherenobiz-database.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/17-setup-wherenobiz-database.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/17-setup-wherenobiz-database.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/17-setup-wherenobiz-database.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/17-setup-wherenobiz-database.sh *

# Нови приложения — setup на УСЛУГИТЕ (systemd + nginx) за House-Look-Book / WhereNoBiz.
# 18/19 нямат позиционни аргументи (само опц. --status); пак даваме bare + "*" форми.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/18-setup-houselookbook-service.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/18-setup-houselookbook-service.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/18-setup-houselookbook-service.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/18-setup-houselookbook-service.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/18-setup-houselookbook-service.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/18-setup-houselookbook-service.sh *

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/19-setup-wherenobiz-service.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/19-setup-wherenobiz-service.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/19-setup-wherenobiz-service.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/19-setup-wherenobiz-service.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/19-setup-wherenobiz-service.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/19-setup-wherenobiz-service.sh *

deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/21-setup-fbp-service.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/21-setup-fbp-service.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/21-setup-fbp-service.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/21-setup-fbp-service.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/21-setup-fbp-service.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/21-setup-fbp-service.sh *

# ECO-3 база данни (SQLite/PostgreSQL) + админи/модератори + рестарт (точка 2 / точка 49).
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/20-setup-eco3-database.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/20-setup-eco3-database.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/20-setup-eco3-database.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/20-setup-eco3-database.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/20-setup-eco3-database.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/20-setup-eco3-database.sh *

# Selflearning Friend relay (точка 80) — setup на услугата.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/22-setup-selflearning-server.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/22-setup-selflearning-server.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/22-setup-selflearning-server.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/22-setup-selflearning-server.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/22-setup-selflearning-server.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/22-setup-selflearning-server.sh *
# Скрейпър услуга (добавено 10.09.2026).
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/26-setup-scraper-server.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/26-setup-scraper-server.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/26-setup-scraper-server.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/26-setup-scraper-server.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/26-setup-scraper-server.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/26-setup-scraper-server.sh *
# FAQ шлюз (добавено 10.09.2026).
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/25-setup-faq-server.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/25-setup-faq-server.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/25-setup-faq-server.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/25-setup-faq-server.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/25-setup-faq-server.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/25-setup-faq-server.sh *
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/23-setup-relay-server.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/23-setup-relay-server.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/23-setup-relay-server.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/23-setup-relay-server.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/23-setup-relay-server.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/23-setup-relay-server.sh *
# Pupikes Medikit (точка 85) — лекарства/заболявания: справки + учене; приема --status/--limit/--per-ip-day/--max-images/--prune (добавено 11.09.2026).
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/27-setup-medikit-server.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/27-setup-medikit-server.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/27-setup-medikit-server.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/27-setup-medikit-server.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/27-setup-medikit-server.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/27-setup-medikit-server.sh *

# Pupikes Token Guard (денонощна авто-защита на токените; block/freeze/pause с операторски ключ) — приема --status/--stop/--restart.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/33-setup-token-guard.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/33-setup-token-guard.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/33-setup-token-guard.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/33-setup-token-guard.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/33-setup-token-guard.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/33-setup-token-guard.sh *

# Selflearning Friend — свързване на робот към сървър (точка 81); приема --deploy/--transfer.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/23-link-selflearning-robot.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/23-link-selflearning-robot.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/23-link-selflearning-robot.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/23-link-selflearning-robot.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/23-link-selflearning-robot.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/23-link-selflearning-robot.sh *

# Selflearning Friend — насочи relay-а към Ollama на хоста (точка 84); приема <IP> <модел> <порт>.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/24-vm-use-host-ollama.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/24-vm-use-host-ollama.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/24-vm-use-host-ollama.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/24-vm-use-host-ollama.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/24-vm-use-host-ollama.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/24-vm-use-host-ollama.sh *

# Обнови по приложение (точки 45-49) — приема hlb|wnb|fbp|portals|chat|eco3.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/30-update-app.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/30-update-app.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/30-update-app.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/30-update-app.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/30-update-app.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/30-update-app.sh *

# Токен монитори (точка 69 / точка 2) — приема token|brch1|multisig.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/31-setup-token-monitor.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/31-setup-token-monitor.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/31-setup-token-monitor.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/31-setup-token-monitor.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/31-setup-token-monitor.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/31-setup-token-monitor.sh *

# Тест робот (точка 17) — инсталира Playwright+Chromium за робота.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/32-setup-robot.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/32-setup-robot.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/32-setup-robot.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/32-setup-robot.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/32-setup-robot.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/32-setup-robot.sh *

# PupikesSendTo (трансфер на файлове) — точка 87. kcy-sendto (node :3016) + nginx /sendto/. Приема --status.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/28-setup-sendto-server.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/28-setup-sendto-server.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/28-setup-sendto-server.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/28-setup-sendto-server.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/28-setup-sendto-server.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/28-setup-sendto-server.sh *

# Pupikes-Desk (отдалечена връзка) — точка 115. kcy-desk (node :3017) + nginx /desk/. Приема --status.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/29-setup-desk-server.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/29-setup-desk-server.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/29-setup-desk-server.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/29-setup-desk-server.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/29-setup-desk-server.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/29-setup-desk-server.sh *

# Наш TURN/STUN сървър (coturn) — точка 89. Резерва за WebRTC при строг NAT. Приема --status.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/34-setup-turn-server.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/34-setup-turn-server.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/34-setup-turn-server.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/34-setup-turn-server.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/34-setup-turn-server.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/34-setup-turn-server.sh *

# Pupikes Дом (поддръжка на дома — ток/вода/комп/мед) — точка 95. kcy-pupikes-dom (node :3018) + nginx /dom/. Приема --status.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/35-setup-pupikes-dom-service.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/35-setup-pupikes-dom-service.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/35-setup-pupikes-dom-service.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/35-setup-pupikes-dom-service.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/35-setup-pupikes-dom-service.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/35-setup-pupikes-dom-service.sh *

# Pupikes-Club-Manager relay (сървърна част — ws :7712 + nginx /lock/) — точка 2. Приема --status.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/36-setup-pupikes-lock-relay.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/36-setup-pupikes-lock-relay.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/36-setup-pupikes-lock-relay.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/36-setup-pupikes-lock-relay.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/36-setup-pupikes-lock-relay.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/36-setup-pupikes-lock-relay.sh *

# Синхронизиране на Pupikes-Authenticator (ws :7714 + nginx /authsync/) — точка 114. Приема --status.
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/37-setup-pupikes-authsync.sh
deploy ALL=(root) NOPASSWD: /var/www/deploy/deploy-scripts/server/37-setup-pupikes-authsync.sh *
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/37-setup-pupikes-authsync.sh
deploy ALL=(root) NOPASSWD: /usr/bin/bash /var/www/deploy/deploy-scripts/server/37-setup-pupikes-authsync.sh *
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/37-setup-pupikes-authsync.sh
deploy ALL=(root) NOPASSWD: /bin/bash /var/www/deploy/deploy-scripts/server/37-setup-pupikes-authsync.sh *

# Systemd service management (само за KCY services)
deploy ALL=(root) NOPASSWD: /bin/systemctl restart kcy-chat
deploy ALL=(root) NOPASSWD: /bin/systemctl restart kcy-eco3
deploy ALL=(root) NOPASSWD: /bin/systemctl restart kcy-portals
deploy ALL=(root) NOPASSWD: /bin/systemctl restart kcy-chat.service
deploy ALL=(root) NOPASSWD: /bin/systemctl restart kcy-eco3.service
deploy ALL=(root) NOPASSWD: /bin/systemctl restart kcy-portals.service
deploy ALL=(root) NOPASSWD: /bin/systemctl status kcy-chat
deploy ALL=(root) NOPASSWD: /bin/systemctl status kcy-eco3
deploy ALL=(root) NOPASSWD: /bin/systemctl start kcy-chat
deploy ALL=(root) NOPASSWD: /bin/systemctl start kcy-eco3
deploy ALL=(root) NOPASSWD: /bin/systemctl stop kcy-chat
deploy ALL=(root) NOPASSWD: /bin/systemctl stop kcy-eco3

# Nginx management
deploy ALL=(root) NOPASSWD: /bin/systemctl reload nginx
deploy ALL=(root) NOPASSWD: /bin/systemctl restart nginx
deploy ALL=(root) NOPASSWD: /bin/systemctl status nginx
deploy ALL=(root) NOPASSWD: /usr/sbin/nginx -t

# Логове (read-only)
deploy ALL=(root) NOPASSWD: /usr/bin/journalctl -u kcy-chat *
deploy ALL=(root) NOPASSWD: /usr/bin/journalctl -u kcy-eco3 *

Defaults:deploy !requiretty
SUDOERS_EOF

echo "[1/3] Валидиране на sudoers entry..."
if ! visudo -c -f "$TMP_FILE" >/dev/null 2>&1; then
    echo "✗ Синтаксисът е invalid:"
    visudo -c -f "$TMP_FILE"
    exit 1
fi
echo "  ✓ Синтаксисът е валиден"

echo ""
echo "[2/3] Инсталиране в ${SUDOERS_FILE}..."
BACKUP=""
if [ -f "$SUDOERS_FILE" ]; then
    BACKUP="${SUDOERS_FILE}.bak-$(date +%Y%m%d-%H%M%S)"
    cp "$SUDOERS_FILE" "$BACKUP"
    echo "  ✓ Backup: $BACKUP"
fi

install -m 0440 -o root -g root "$TMP_FILE" "$SUDOERS_FILE"
echo "  ✓ Инсталирано (mode 0440, owner root:root)"

echo ""
echo "[3/3] Проверка че sudo системата е здрава..."
if ! visudo -c >/dev/null 2>&1; then
    echo "✗ sudo конфигурацията е счупена! Връщам backup..."
    if [ -n "$BACKUP" ]; then
        cp "$BACKUP" "$SUDOERS_FILE"
    else
        rm -f "$SUDOERS_FILE"
    fi
    exit 1
fi
echo "  ✓ Цялата sudo конфигурация е валидна"

# ── Права за СВАЛЯНЕ от pupikes.app (оправя 500 при сваляне на APK) ──────────────
# Пуска се тук, защото опция 9 върви като root и е бърз начин да се оправят правата
# БЕЗ пълна пренастройка на домейна. Оправя два неща:
#   1) папката /apk (директория + файлове) → четими от nginx;
#   2) htpasswd файла с паролата → четим от воркера на nginx (www-data). Ако не е —
#      auth_basic_user_file гърми с „Permission denied" → 500 СЛЕД въвеждане на паролата.
APK_DIR="/var/www/html/apk"
APK_HTPASSWD="/etc/nginx/pupikes-apk.htpasswd"
NGINX_GRP="$(id -gn www-data 2>/dev/null || echo www-data)"
if [ -d "$APK_DIR" ]; then
    chown -R root:kcy "$APK_DIR" 2>/dev/null || true
    chmod -R 755 "$APK_DIR" 2>/dev/null || true
    echo "  ✓ права на $APK_DIR (папка + файлове) → 755, root:kcy"
fi
if [ -f "$APK_HTPASSWD" ]; then
    chown "root:$NGINX_GRP" "$APK_HTPASSWD" 2>/dev/null || true
    chmod 644 "$APK_HTPASSWD" 2>/dev/null || true
    echo "  ✓ права на паролата ($APK_HTPASSWD) → 644, четима от nginx — оправя 500 при сваляне"
fi

echo ""
echo "════════════════════════════════════════════════════════════"
echo "  ✓ Готово!"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "Сега 'deploy' може да run-не БЕЗ парола:"
echo ""
echo "  инсталацията (от менюто: опция 2/4) — пуска се БЕЗ парола"
echo "  sudo systemctl restart kcy-chat"
echo "  sudo systemctl status nginx"
echo ""
echo "Тест:"
echo "  su - deploy"
echo "  пусни инсталацията от менюто: опция 2/4"
echo ""
echo "За премахване по-късно:"
echo "  sudo rm $SUDOERS_FILE"
echo ""
