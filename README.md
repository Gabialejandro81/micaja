# MiCaja

Aplicación web personal de ingresos y gastos. Independiente de MisTarjetas.

- Modo prueba local y conexión Google Sheets vía OAuth 2.0 (GIS).
- CAJA: fecha (A), mes calculado (B, no se toca), tipo, categoría, detalle, monto, medio y MiCaja ID (H).
- CONFIG: ingresos B, medios C, gastos M.
- Importes positivos para ambos tipos; saldo inicial separado del ingreso mensual.
- Envío con ID UUID persistente hasta verificarlo, reintento sin reinsertar un ID ya confirmado.
- Lectura de movimientos manuales; edición y borrado solo de los creados por MiCaja. Borrado de celdas de entrada conservando B, sin eliminar filas.
- El repositorio no contiene datos financieros, ID de planilla ni tokens. El cliente OAuth es un identificador público.

## Puesta en marcha
1. Activar GitHub Pages desde main, raíz.
2. Abrir la aplicación y probar el modo local.
3. Conectar primero una **copia de Finanzas**. H1 debe decir exactamente MiCaja ID y H debe estar libre e integrado al rango de movimientos, incluyendo cualquier ordenamiento o tabla existente. No preparar la planilla real hasta validar.
4. Probar alta, actualización, borrado y fórmulas con datos ficticios. Verificar hoja CAJA y Dashboard.
5. Solo después conectar la planilla real preparada.

**Limitación:** Google Sheets no ofrece una transacción de lectura/escritura condicional para estas operaciones. No editar u ordenar CAJA desde otro dispositivo mientras MiCaja guarda un movimiento. El bloqueo local evita simultaneidad entre pestañas compatibles del mismo navegador. Si falla la conexión, sincronizar antes de repetir. No se guardan contraseñas ni secretos. La app usa la sesión temporal de Google; al reabrir puede pedir autorización.

## Archivos
index.html, style.css, core.js, app.js, manifest.webmanifest, sw.js, iconos y aviso de privacidad.

## Versión 0.2
Las escrituras rotan el rango con nombre MiCaja_Revision_v2 (H1) en el mismo lote que los datos. Una revisión desactualizada bloquea el lote. Actualizá todos los dispositivos antes de usar esta versión. No ordenes ni edites manualmente mientras se guarda. La tabla completa se amplía de a 100 filas si coincide con el final de CAJA. El modo prueba cierra la sesión local sin revocar el permiso compartido. La reconexión a Internet reintenta altas pendientes con la página abierta y la sesión vigente. Si la sesión venció, volvé a autorizar Google. Los importes ocultos solo tienen protección visual.

## Versión 0.3
Ajustes permite elegir apariencia automática, clara u oscura. Ocultar importes y contraer el resumen se guardan por navegador. El período es de consulta y no cambia la fecha del formulario. El resumen incluye movimientos confirmados antes de filtrar. Los ingresos excluyen el saldo inicial. El disponible anual corresponde al último mes con datos. Sin datos confirmados se muestra un guion.

## Versión 0.4
Al iniciar, MiCaja recupera la última lectura guardada exclusivamente para la planilla seleccionada. Esa lectura se marca como copia local. El botón ↻ sincroniza o inicia la autorización de Google directamente. Los nuevos movimientos pueden quedar pendientes sin red o sesión; cada alta se conserva con su UUID y el ID de la planilla en almacenamiento local. Se registra si se intentó enviar antes de iniciar la escritura. Los pendientes sin intento de envío se pueden corregir o quitar. Las escrituras contra registros confirmados requieren conexión y lectura reciente; las altas se verifican por UUID antes de quitar el pendiente. La copia no contiene el token de Google. Se puede borrar desde Ajustes, los pendientes se conservan.
Si un alta ya tuvo un intento de envío y no se puede resolver con sincronización, Ajustes permite verificarla y quitar exclusivamente la copia pendiente. Si está confirmada, conserva CAJA. Si no está, cambia la revisión de la tabla antes de quitarla para bloquear escrituras anteriores de MiCaja.

Pruebas locales sin Google, con datos simulados: `node tests/offline.test.cjs`.
