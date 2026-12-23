@echo off
rem XM - OnHold: junta os exports do SPX da pasta Downloads e manda o relatorio pelo sistema.
rem Duplo clique (o XM Espelho poe o atalho "XM - OnHold" na Area de Trabalho).
cd /d "%~dp0"
title XM - OnHold
python gerar_onholds.py %*
