# diadia (día a día)

Organizador personal del día (tareas de casa, trabajo, estudio, salud, trámites), hábitos y foco anti-procrastinación. Minimalista y local. PWA: un solo código para Android y laptop; los datos viven en el dispositivo (IndexedDB) y nada sale de él.

## Comandos

```bash
npm run dev      # servidor de desarrollo
npm test         # tests de la lógica de hábitos
npm run build    # build de producción (genera el service worker)
npm run lint
```

## Estructura

```
src/
  db.ts          esquema Dexie, tipos, escrituras y migraciones
  areas.ts       áreas de las tareas (Estudio, Trabajo, Casa, Salud, Personal, Recados)
  habits.ts      lógica pura: fechas, rachas con perdón, consistencia (con tests)
  anti.ts        lógica pura del día: estado y orden de tareas, ocio, pings, avisos (con tests)
  hooks.ts       consultas en vivo (hábitos, tareas, foco…)
  focusState.ts  datos combinados del día, descanso, empezar una tarea con temporizador
  App.tsx        navegación: Hoy · Agenda · Hábitos · Progreso, Ajustes aparte, sesión a pantalla completa
  Day.tsx        pantalla "Hoy": resumen, "lo siguiente", tareas, hábitos, ocio
  Agenda.tsx     próximos días y tareas sin fecha
  TaskList.tsx   fila de tarea, alta rápida y editor (área, fecha, hora, duración)
  Session.tsx    bloque de foco y ocio a pantalla completa; descanso
  Organize.tsx   organizar el día con IA, saltar con razón, "Perdí el tiempo"
  HabitsDay.tsx  hábitos del día (dentro de Hoy)
  HabitList.tsx  lista de hábitos · HabitForm.tsx crear / editar
  Progress.tsx   revisión semanal, calendario por hábito, sueño, horas de riesgo · CheckIn.tsx registro del día
  SettingsScreen.tsx  pantalla de Ajustes (SettingsPanel + FocusSettings + Backup)
  ai.ts / gemini.ts   IA opcional (Gemini)
  transfer.ts    exportar e importar (fusión por fila)
  reminderPlan.ts / reminders.ts  recordatorios de hábitos en Android
android/         proyecto nativo (Capacitor)
```

Cuidado con los nombres de archivo que solo se diferencian en mayúsculas (`Settings.tsx` vs `settings.ts`): en Windows son el mismo archivo y rompen el build.

## Decisiones de diseño

- **Racha con perdón:** un fallo aislado no la rompe; dos seguidos sí ("nunca falles dos veces"). La unidad en curso (hoy / esta semana) nunca cuenta como fallo.
- **Versión mínima:** cada hábito puede tener una versión pequeña que también cuenta. Un mal día sigue sumando.
- **Día local con corte a las 4am:** acostarse a la 1am sigue siendo "hoy". Las fechas se guardan como `YYYY-MM-DD`, no como timestamp UTC.
- **Preparado para sincronizar:** cada fila tiene `updatedAt` y `deletedAt` (borrado lógico); las marcas usan id `habitId_fecha`. Fusionar dos dispositivos = quedarse con el `updatedAt` más reciente por fila.
- **Límite suave de 5 hábitos activos.**
- **Tareas sin culpa:** no hay "vencidas". Lo que quedó sin hacer aparece al día siguiente en "Sin terminar de antes" para pasarlo a hoy o soltarlo. Aviso suave a partir de 7 tareas en un día.
- **Franjas del día (opcionales):** mañana / tarde / noche; los encabezados solo aparecen si algún hábito tiene una.
- **Copia de seguridad con fusión:** al importar, cada fila entra solo si es nueva o más reciente que la local, así que importar dos veces no duplica nada.

## Publicación (GitHub Pages)

`.github/workflows/deploy.yml` corre los tests, compila y publica en cada push a `main`. La app se sirve en `/<nombre-del-repo>/` (variable `BASE_PATH`). Solo se publica el código; los datos quedan en cada dispositivo. Al haber una versión nueva, la app avisa ("Hay una versión nueva · Actualizar").

## App de Android (recordatorios)

Una PWA no puede programar notificaciones de forma fiable, así que los recordatorios viven en una app nativa (Capacitor) que envuelve la misma web. Requisitos: JDK 17+ y el Android SDK (plataforma 36).

```bash
npm run android:sync          # compila la web y la copia al proyecto Android
cd android
./gradlew assembleDebug       # genera app/build/outputs/apk/debug/app-debug.apk
```

- Crea `android/local.properties` con `sdk.dir=<ruta al Android SDK>` (no se sube a git).
- Instalar el APK en el celular requiere permitir "instalar apps desconocidas". Es una versión de depuración, sin firmar para tienda.
- **La app instalada guarda sus datos aparte de la PWA de Chrome.** Para pasar de una a otra: Exportar en una e Importar en la otra.
- Los avisos se reprograman solos (14 días hacia delante) al cambiar hábitos, marcas o ajustes, y no avisan de lo que ya hiciste ese día.
- Por privacidad la copia de seguridad automática de Android está desactivada (`allowBackup=false`): si desinstalas la app, los datos se pierden; exporta una copia antes.
- Capacitor 8 compila con Java 21. Si no lo tienes, Gradle lo descarga solo (`org.gradle.toolchains.foojay-resolver-convention` en `android/settings.gradle`).

## Movimiento

Todo con CSS (sin librerías): transición al cambiar de pantalla, píldora deslizante en la navegación, palomita que se dibuja, anillo que se llena y brilla al completar el día, entrada escalonada de filas, tareas que se deslizan al quitarlas, y vibración corta al completar (solo Android). Con `prefers-reduced-motion` todo el movimiento se desactiva.

## El día (tareas + foco)

- **Tareas** con área, fecha opcional ("sin fecha" = para cuando se pueda), hora opcional (con hora, avisa) y duración. Lo que quedó sin hacer aparece en "Sin terminar de días anteriores" para pasarlo a hoy, dejarlo sin fecha o soltarlo.
- **Hoy** muestra arriba tareas hechas, minutos de foco y ocio ganado; luego **"Lo siguiente"** (la próxima tarea, por hora) con un botón para empezarla con temporizador, "solo 2 minutos", saltarla u "otra cosa".
- **Temporizador para cualquier tarea** (▶): pantalla completa sin pestañas, la pantalla no se apaga, cuenta las salidas de la app, "Me distraje" anota la distracción como tarea. Al terminar, "¿Lo cumpliste?": si sí, la tarea queda hecha. Después, descanso con su temporizador.
- **Fecha importante** opcional (examen, entrega…) con cuenta regresiva en Hoy.
- Migración: en la versión 6 de la base, el antiguo "plan del día" y la "lista de preparación" pasan a ser tareas (también al importar copias viejas).

### Anti-distracción (contra "pasé horas jugando sin darme cuenta")

- **Organizar mi día con IA:** escribes qué tienes que hacer y cuándo estás libre; la IA propone un horario que reprograma tus pendientes (sin borrar nada) y añade lo nuevo.
- **Ocio con temporizador** (`Play.tsx`): cada bloque de foco cumplido da minutos de ocio (60%, configurable). Aviso a 5 min del final, alarma y avisos que escalan si te pasas; el tiempo de más se descuenta.
- **"¿Qué estás haciendo ahora?"** (`Watcher.tsx`): pregunta cada N min en tu horario (no durante foco, descanso ni ocio con temporizador).
- **Saltar con razón:** hay que escribir el porqué y la IA responde a esa excusa concreta, con tu historial.
- **"Perdí el tiempo"**: registras cuánto y con qué; la IA reacomoda lo esencial del resto del día, sin culpa.
- **Horas de riesgo** (en Progreso): horas con más salidas, "jugando", tareas saltadas y recaídas; la IA da hallazgos y cambios concretos.
- Todo funciona sin IA (con mensajes fijos y a mano).

### IA (Gemini)

- La clave se pega en **Ajustes (⚙) → Inteligencia artificial** y se guarda solo en el dispositivo (`localStorage`): no va en el código, en GitHub ni en la copia de seguridad. Se manda en la cabecera `x-goog-api-key`, nunca en la URL.
- `gemini.ts`: cliente mínimo (respuestas JSON con esquema, errores legibles, comprobación de la clave y elección de un modelo "flash"). `ai.ts`: los prompts y el contexto que se envía (tareas de hoy y sin fecha, foco, saldo de ocio, fecha importante; nunca la copia entera).
- Solo se llama a la IA cuando tocas un botón.

### Avisos

`planAntiNotifications` (en `anti.ts`) calcula todo lo que hay que avisar a futuro (fin de bloque y de descanso, tareas con hora, ocio, pings). En Android se programan como notificaciones locales marcadas `extra.owner = 'anti'`, para que los recordatorios de hábitos no las borren. En la web, `Watcher` los dispara (sonido + notificación del navegador) **solo mientras diadia esté abierta**, aunque sea en otra pestaña.

## Hoja de ruta

Hecho:

- [x] Hábitos, pantalla Hoy, versión mínima, racha con perdón, franjas del día
- [x] Tareas de hoy / mañana / pendientes de antes (editar, deshacer)
- [x] Copia de seguridad con fusión (exportar, importar, compartir); publicación en GitHub Pages
- [x] Animaciones y transiciones
- [x] Corregir días anteriores (hasta 30 días atrás)
- [x] Check-in diario (ánimo, energía, sueño, nota) y revisión semanal
- [x] Seguimiento del sueño (duración, regularidad, noches en la hora objetivo)
- [x] Progreso: calendario de calor de 12 semanas y estadísticas por hábito
- [x] Hábitos con cantidad (vasos, minutos, páginas)
- [x] Pausa de hábitos sin perder la racha
- [x] Ajustes: tema claro/oscuro, hora de corte del día
- [x] Recordatorios en Android (Capacitor). Verificado en un emulador (Android 16): alarmas exactas programadas, aviso entregado a la hora, se cancela el de hoy al marcar el hábito, los datos persisten al reiniciar, y compartir la copia abre el menú de Android. **Falta probarlo en un teléfono real.**
- [x] Tests automáticos de la lógica, la fusión de copias y el plan de recordatorios

Pendiente:

1. [ ] **Probar los recordatorios en tu teléfono real.** Algunos fabricantes (Xiaomi, Samsung, Huawei…) matan las alarmas de apps en segundo plano: puede hacer falta desactivar el ahorro de batería para la app.
2. [ ] **Sincronizar celular y laptop sin servidor de terceros.** Hoy es exportar/importar (con "Compartir" en Android). Sincronización directa: WebRTC con emparejamiento por código o QR.
3. [ ] Reordenar tareas; tareas con hora o franja del día.
4. [ ] Tests de pantallas (hoy solo hay de lógica y datos).
5. [ ] Firmar el APK para poder actualizarlo sin desinstalar.
6. [ ] Si algún día es comercial: cuentas, sincronización en la nube y monetización.
