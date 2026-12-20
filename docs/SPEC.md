# Ogmios — Especificación del MVP

> Aplicación de escritorio open source para mejorar el inglés conversando con Claude.
> El usuario habla (voz o texto) sin interrupciones; al final recibe poco feedback, bien elegido,
> y una memoria de errores guía las siguientes conversaciones.

Estado: borrador v1 · Fecha: 2026-09-24 · Licencia: AGPL-3.0

---

## 0. Resumen en una página

| Decisión   | Valor                                                                                   |
| ---------- | --------------------------------------------------------------------------------------- |
| Usuario    | Adulto de cualquier idioma nativo que quiere hablar inglés con más soltura              |
| Plataforma | Escritorio: Linux, macOS, Windows (desarrollo y pruebas en Linux)                       |
| Stack      | Tauri 2 + React + TypeScript + Tailwind CSS; sidecar Node/Bun para Claude; SQLite local |
| Modelo     | Claude (un solo modelo elegido por el usuario para todo; recomendado Sonnet 5)          |
| Conexión   | API key (vía segura) + Claude Code local (binario del usuario, con aviso de riesgo)     |
| Entrada    | Voz → texto local (editable antes de enviar) o texto escrito                            |
| Salida     | Texto; el inglés en pantalla se lee con una voz local opcional (§12)                    |
| Datos      | 100 % locales                                                                           |
| Idioma UI  | Inglés y español, con i18n listo para más                                               |
| Feedback   | Al final de la sesión: 1 foco + 2 menores, autocorrección primero                       |
| Objetivo   | Open source, reputación. Todo lo discutido entra al MVP, construido en hitos            |

**Principio rector:** disfrute primero, nunca saturar. Cada pantalla y cada reporte se miden contra
esa regla. Si algo abruma, se colapsa, se acorta o se hace opcional.

---

## 1. Viabilidad

**Veredicto: viable.** El hueco de mercado es real y la técnica existe. Un riesgo serio (política de
Anthropic) está mitigado con la vía de API key.

### 1.1 Mercado

Ningún producto combina las cinco piezas centrales: feedback solo al final, limitado a 1–3 puntos,
memoria de errores entre sesiones, drills de la estructura fallada y "trae tu propio modelo".
Cada pieza existe por separado (ver §2).

### 1.2 Política de Anthropic (riesgo principal)

Verificado en la documentación oficial (2026-09-24):

- Agent SDK: _"Unless previously approved, Anthropic does not allow third party developers to offer
  claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK."_
- Legal and compliance: los desarrolladores deben usar API key; no pueden ofrecer login de claude.ai
  ni enrutar peticiones por planes Free/Pro/Max, ni recolectar esas credenciales. **Pero** no impide
  que el usuario inicie sesión en el binario **sin modificar** de Claude Code con su propia cuenta.
- Enero 2026: Anthropic bloqueó clientes OAuth de terceros (OpenCode). Abril 2026: según prensa,
  las suscripciones dejaron de cubrir uso vía arneses de terceros.

Consecuencias para Ogmios:

1. **API key es la vía por defecto** y la recomendada en el onboarding.
2. **Claude Code local** se ofrece como opción: Ogmios ejecuta el `claude` que el usuario ya instaló
   y autenticó. Ogmios nunca ve, guarda ni pide credenciales de claude.ai. Se muestra un aviso claro:
   "Usa tu instalación de Claude Code. Anthropic puede limitar este uso en apps de terceros."
3. Antes de promocionar la vía de suscripción, pedir aprobación escrita a Anthropic.
4. Nunca implementar un flujo OAuth propio contra claude.ai.

Fuentes: https://code.claude.com/docs/en/agent-sdk/overview ·
https://code.claude.com/docs/en/legal-and-compliance · https://www.anthropic.com/legal/consumer-terms

### 1.3 Costo por sesión (estimación, no medido)

Supuestos: sesión de 20 min, ~40 turnos, ~2.000 palabras del usuario, prompt de sistema de 2–3k
tokens, historial reenviado con caché, más un análisis final.

| Modelo    | Precio in/out por MTok | Sesión con caché (estimado) |
| --------- | ---------------------- | --------------------------- |
| Haiku 4.5 | $1 / $5                | ~$0.10                      |
| Sonnet 5  | $2 / $10               | ~$0.20–0.25                 |
| Opus 5.5  | $4 / $20               | ~$0.40                      |
| Fable 5.1 | $10 / $50              | ~$0.85                      |

Se mide de verdad en el Hito 0 con el campo `usage` del resultado. Opus 5.5 no permite apagar el
razonamiento (thinking), lo que añade latencia en la charla: por eso se recomienda Sonnet 5.

---

## 2. Competencia

| Producto              | Precio     | Feedback                     | Memoria de errores                 | Trae tu modelo   |
| --------------------- | ---------- | ---------------------------- | ---------------------------------- | ---------------- |
| Speak Premium Plus    | $40/mes    | En vivo + breve al final     | Sí, con drills de frases similares | No               |
| Langua                | ~$200/año  | En vivo + reporte final      | Parcial                            | No               |
| Praktika              | $10/mes    | En vivo, sin resumen         | No                                 | No               |
| Univerbal             | ?          | En vivo, "mejor versión"     | Lista plana de errores             | No               |
| Pingo AI              | $15–18/mes | Al final, nota inflada       | No                                 | No               |
| Loora                 | ?          | En vivo + resumen            | Débil                              | No               |
| Duolingo Max          | ~$30/mes   | Al final (Roleplay)          | Solo repaso Duolingo               | No               |
| polyglot (OSS, 2.6k★) | Gratis     | En vivo                      | No                                 | API keys         |
| freelingo (OSS)       | Gratis     | Plan CEFR + flashcards       | Sí                                 | Anthropic/Ollama |
| EchoWise (OSS, Tauri) | Gratis     | Nunca interrumpe, nota 1–100 | No                                 | OpenAI           |

**Huecos que Ogmios llena:**

1. Feedback diferido de verdad, sin notas infladas.
2. Priorización explícita: pocos errores, los que importan, el resto guardado.
3. Estados por error (detectado → foco → mejorando → dominado → recaída), medidos en conversación
   espontánea, no en ejercicios.
4. "Pudiste decir…" sobre lo que el usuario realmente dijo, después de la charla.
5. Escritorio, local, gratis, con la cuenta de Claude del usuario.
6. Buen nivel para avanzados (C1+), donde los competidores quedan cortos.

Competidor a vencer: **Speak Premium Plus** (el único maduro con memoria + drills).
Referencia de calidad conversacional: **Langua**.

---

## 3. Principios de diseño (con base en investigación)

Etiquetas: **[F]** evidencia fuerte · **[M]** mixta · **[I]** inferencia de diseño.

1. **Corregir funciona y dura** [F] (Lyster & Saito 2010; Li 2010). El feedback es el núcleo, no un extra.
2. **Diferir tiene un costo** [M]. Se compensa mostrando la frase exacta del usuario con su contexto.
   Durante la charla, Claude sí pide aclaración cuando de verdad no entiende ("Sorry, do you mean…?").
   Eso es conversación real, no corrección.
3. **Autocorrección primero en errores de regla** [F] (prompts > recasts, sobre todo en niveles bajos).
   En vocabulario y colocaciones se da la versión correcta directo [M].
4. **Pocos errores a la vez** [M]. 1 foco + 2 menores.
5. **Priorizar:** errores globales (impiden entender) → recurrentes → "listos" (a veces bien, a veces
   mal) → tratables por regla. Ignorar deslices que el usuario ya corrigió y estructuras muy por
   encima de su nivel [I].
6. **Dominar = uso espontáneo** [I]. Los drills ayudan, pero solo la conversación prueba dominio.
7. **Drills mezclados** [M]. Una ronda corta de la misma estructura para calentar, luego mezclada con
   otros errores activos.
8. **Tarea, no interrogatorio** [F]. Claude opina, cuenta anécdotas, crea huecos de información.
   El usuario produce al menos el 60 % de las palabras.
9. **La novedad se agota** [M] (Wu & Yu 2023). Rotar modos y personalidades; progreso visible.
10. **Menos ansiedad, mejor aprendizaje** [F] (r = −.36, Teimouri 2019). Sin corrección en vivo,
    texto como opción suave, racha que no castiga.

---

## 4. Niveles

| Nivel en UI | CEFR  | Turno de Claude          | Meta por turno del usuario (inicial, ajustable) | Prioridad del feedback                        |
| ----------- | ----- | ------------------------ | ----------------------------------------------- | --------------------------------------------- |
| Básico      | A1–A2 | 1–2 frases cortas        | 5–15 palabras                                   | Fluidez y hacerse entender                    |
| Intermedio  | B1–B2 | 2–3 frases (B2: hasta 4) | 20–60 palabras                                  | + precisión en patrones frecuentes            |
| Avanzado    | C1–C2 | hasta 4 frases           | 60–120 palabras                                 | Complejidad, precisión, registro, naturalidad |

El nivel controla:

- **Vocabulario y gramática de Claude.**
- **Largo de respuesta esperada** (pista + medidor, §6.3).
- **Tipo de preguntas:** básico = hechos concretos y opciones; avanzado = hipótesis, debate, matices.
- **Exigencia del feedback:** básico ignora detalles finos; avanzado corrige registro y naturalidad.
- **Andamiaje:** básico muestra palabras clave e inicios de frase ("I think that…"); avanzado, nada.
- **Idioma nativo permitido:** básico puede mezclar palabras de su idioma (Claude da la palabra en
  inglés en su respuesta); avanzado, todo en inglés.
- **Ritmo y modismos de Claude:** básico, frases simples; avanzado, phrasal verbs, idioms, humor.
- **Estructura objetivo:** Claude provoca el uso de los patrones en foco (§8.5).

**Nivel estimado.** El usuario elige nivel por sesión. Tras cada análisis, Ogmios estima el CEFR con
una rúbrica de 5 dimensiones (rango, precisión, fluidez, interacción, coherencia; CEFR Companion
Volume, apéndice 3) más las métricas de §10. Si 3 sesiones seguidas quedan fuera del nivel elegido,
sugiere cambiar. Nunca cambia solo.

---

## 5. Onboarding (primera vez)

Pantallas, una por paso, saltables salvo 1 y 5:

1. **Idioma nativo** (define idioma del feedback y la UI si hay traducción).
   El español que escribe la app es neutro, latinoamericano: «ustedes», nunca «vosotros» ni sus
   formas; «tú», nunca «vos»; sin modismos ni jerga de un país, España incluida. Es una regla de lo
   que escribe la app: el español del alumno no está mal por ser de un país. El código rechaza una
   traducción de frase que diga «vosotros»; las guardadas antes se traducen otra vez, y la versión
   de un párrafo también, salvo que el alumno ya lo haya traducido de vuelta. Una forma de verbo
   guardada con «vosotros» («jurasteis») se pide otra vez, para no dar por mala «juraron».
2. **Nombre** (opcional).
3. **Para qué quieres inglés:** trabajo · viajes · exámenes · social · otro. Afecta prioridades:
   trabajo sube el peso de registro formal; social, el de naturalidad.
4. **Intereses:** chips + texto libre. Alimenta temas sugeridos.
5. **Conexión a Claude:** API key (recomendado) o Claude Code local (detecta `claude` en PATH, prueba
   con una llamada mínima, muestra el aviso de §1.2). Selector de modelo y de esfuerzo (§13).
6. **Voz:** descarga de uno o varios modelos de voz a texto (muestra tamaño) y elección del que se
   usa, o "solo texto por ahora". Ninguno viene elegido.
7. **Variante de inglés:** americano / británico.
8. **Recordatorio diario:** hora o ninguno.
9. **Nivel inicial:** básico / intermedio / avanzado, con una descripción de una línea de cada uno.

El perfil sigue creciendo: durante el análisis, Claude extrae datos que el usuario mencionó
("trabajo en logística", "tengo un perro") y los guarda en `profile_facts`. El usuario puede verlos y
borrarlos.

---

## 6. Flujo de una sesión

### 6.1 Hoy y Charla

La app abre en **Hoy** (§17). Cada lugar tiene la misma composición: una columna de cristal a la
izquierda y una escena en 3D a la derecha; una bajo la otra cuando la ventana es estrecha.

- **Hoy:** el **repaso diario** como una sola cola con todo lo que vuelve ese día: palabras (§9.4),
  ejercicios de los patrones (§9) y estructuras (§9.7). Cada fila dice cuántas vuelven y de dónde
  salen. Un botón empieza por la primera que tiene algo; cada fila empieza la suya. Sin nada
  pendiente, el botón ofrece un repaso extra: una ronda de ejercicios. Debajo, lo que quedó en
  pausa (dictados y sesiones de estructuras). La escena levanta el día como relieve: una torre por
  tipo de repaso, tan alta como lo que vuelve, la que toca primero encendida, y dos plataformas
  bajas para seguir en el libro y en la charla.
- **Charla:** la esfera, el saludo y un tema sugerido ya cargado, con la línea de foco debajo
  ("Estás trabajando: present perfect"). Un botón grande **"Empezar charla"** y, a su lado,
  "Otro tema", "Personalizar" (abre el setup completo) y "Continuar la anterior" si existe. Un clic
  empieza.
- **Para hoy (en Charla):** bajo las acciones, una sola línea discreta con el reto, la rotación o
  el cambio de nivel, en ese orden. Si hay más de una, "Ver más" despliega las demás ahí mismo.
- **Lo que estás puliendo:** los patrones activos con «Practicar 2 min» en cada uno, y una ronda en
  cualquiera de los cuatro formatos (§9.1). En la columna, la voz como sus dos interruptores (§12)
  y las charlas anteriores con su reporte.

### 6.2 Setup de sesión

- **Tema:** prompt corto (máx. 200 caracteres) o chips sugeridos del perfil.
- **Nivel:** básico / intermedio / avanzado.
- **Modo:** charla casual · entrevista de trabajo · debate · contar una historia · roleplay
  (restaurante, aeropuerto, reunión…) · material propio (pegar un artículo o correo).
- **Personalidad de Claude:** amigo curioso · entrevistador exigente · colega de trabajo ·
  alguien que no está de acuerdo contigo.
- **Enfoque:** libre · practicar lo pendiente (Claude guía la charla hacia los patrones en foco).
- **Duración objetivo:** 5 · 10 · 20 min de habla · sin límite.

Se recuerda la última configuración.

### 6.3 Conversación

- Claude abre con **una pregunta inicial que abre pero guía**: concreta, ligada al tema, y cuya forma
  sugiere el largo esperado. Ejemplo intermedio, tema "mi trabajo":
  _"What's one thing you did at work this week that you're proud of? Tell me what happened."_
- Bajo cada pregunta, **pista de largo**: "Try 2–3 sentences".
- **Medidor en vivo:** barra que se llena mientras el usuario habla o escribe, hasta la meta del
  nivel. Sin castigo si no llega.
- **Mensaje animador** fijo y discreto, que rota:
  "Keep going — say it however you can. We'll fix things at the end."
- **Micrófono:** pulsar para hablar (push-to-talk) o alternar. Al soltar, aparece la transcripción
  editable. Enviar con Enter.
- **Botón "¿Cómo digo…?":** el usuario escribe en su idioma y recibe 1–3 opciones en inglés al
  instante. Única excepción a "no corregir en vivo". Se guarda para el reporte (vocabulario).
- **Claude no corrige.** Si el usuario mezcla idiomas en nivel básico, Claude usa la palabra en inglés
  dentro de su respuesta de forma natural. Si no entiende, pide aclaración.
- **Botón "Terminar"** siempre visible.

### 6.4 Meta de duración (por producción, no por reloj)

El tiempo se mide en **minutos de habla**, no en tiempo de pantalla:

- Voz: segundos con voz detectada (VAD, detección de actividad de voz) en los audios del usuario.
- Texto: palabras escritas ÷ 100 palabras/min (constante estimada, ajustable).

Al llegar a la meta: aviso discreto "Llegaste a tu meta. ¿Seguir o ver feedback?". Diez minutos en
silencio no cuentan.

### 6.5 Edición de la transcripción

Se guardan dos textos por turno: `said_text` (lo transcrito) y `sent_text` (lo enviado).
**Solo se evalúa `sent_text`.** Editar antes de enviar nunca cuenta como fallo: el modelo de voz
confunde palabras y estructuras, y el usuario tiene que poder arreglarlas sin castigo. Un patrón bien
usado en el texto enviado es un uso correcto completo, aunque se haya corregido antes de enviar.

El análisis igual clasifica cada cambio (error del modelo de voz o autocorrección del usuario) solo
para el reporte ("Lo notaste tú solo"); no genera eventos ni afecta el estado del patrón.

Automático, sin preguntar al usuario.

---

## 7. Reporte de fin de sesión

Se presenta **por pasos**: una tarjeta a la vez, estilo historias, cada una saltable. Duración
objetivo de lectura: ≤ 2 min. Orden:

1. **Logro.** 1–2 cosas concretas que hizo bien, con evidencia ("Usaste bien el past simple 8 veces").
   Incluye **tu mejor frase** de la sesión (va a la colección del perfil).
2. **Foco (1).** El error prioritario:
   - Errores de regla: la frase original marcada → "¿Puedes arreglarla?" → el usuario escribe o dice
     su intento → pista si falla → corrección + explicación de una o dos líneas en su idioma.
   - Errores de vocabulario o colocación: frase original → versión correcta → por qué.
   - Si el patrón es recurrente: "Esto apareció en 4 de tus últimas 6 charlas" o
     "Antes 5 veces, hoy 1".
3. **Menores (2).** Formato corto, mismo flujo.
4. **Pudiste decir…** 2–3 frases correctas pero mejorables, con versión más natural o rica.
5. **Cómo lo diría un nativo.** Otro fragmento de la charla, lado a lado con su reescritura, y
   debajo hasta 3 cambios (qué dijo → qué diría un nativo, y por qué en su idioma), marcados en
   ambos textos.
6. **Vocabulario.** Palabras pedidas con "¿Cómo digo…?" y 2–3 palabras útiles que usó Claude.
7. **Métricas.** Minutos de habla, palabras, errores por 100 palabras, palabras por turno, variedad
   léxica. Siempre como tendencia frente a sesiones anteriores, nunca como nota.
8. **Reto para la próxima.** Una misión: "En tu próxima charla usa 2 veces el present perfect".
   Se valida sola en la siguiente sesión.
9. **Cierre.** "¿Practicar este punto 2 min?" (drill opcional) · "Otra charla" · "Listo".

Cada corrección tiene un botón **"No estoy de acuerdo"**: marca el evento como disputado, no cuenta
para la memoria y queda registrado para mejorar los prompts. Protege la confianza ante falsos
positivos del modelo.

**Sin calificación numérica.** Nivel CEFR estimado solo en el mapa de progreso.

---

## 8. Memoria de errores

### 8.1 Concepto

Un **patrón** es un error recurrente normalizado ("present perfect vs past simple con time
expressions", "falta de artículo antes de sustantivos contables", "make vs do").
Cada aparición o uso correcto en el texto enviado es un **evento** ligado a un turno.

### 8.2 Estados

```
Detectado ──(elegido como foco)──▶ En foco ──(≥40 % correcto)──▶ Mejorando ──(criterio)──▶ Dominado
                                      ▲                                                     │
                                      └──────────────── Recaída ◀──(falla tras dominar)─────┘
```

| Estado    | Criterio                                                                                                              |
| --------- | --------------------------------------------------------------------------------------------------------------------- |
| Detectado | Apareció al menos una vez; no se ha mostrado como foco                                                                |
| En foco   | Elegido como foco o menor en un reporte                                                                               |
| Mejorando | 40–79 % de usos correctos espontáneos, o correcto solo en drills                                                      |
| Dominado  | ≥80 % correcto en ≥3 conversaciones distintas, ≥5 contextos obligatorios, último uso ≥7 días después del último drill |
| Recaída   | Falla en conversación estando Dominado; vuelve a En foco con prioridad alta                                           |

"Contexto obligatorio" = un punto donde la estructura era necesaria (p. ej., hablar de experiencias
de vida sin fecha pide present perfect).

Todos los umbrales son constantes configurables en código.

### 8.3 Límites

- Máximo **1 foco activo** hasta que pase a Mejorando; máximo **3 patrones activos** (En foco o
  Mejorando) a la vez. El resto espera en Detectado.
- El foco no cambia en cada sesión: se mantiene hasta que avance, para no dispersar.

### 8.4 Priorización (código determinista, no el modelo)

El modelo etiqueta; el código decide. Puntaje por patrón candidato:

```
score = 3·global            // impide entender
      + 2·min(sesiones_con_error, 4)/4
      + 2·listo             // 20–79 % correcto: a veces bien, a veces mal
      + 1·por_regla         // tratable con una regla
      + 1·peso_meta         // p. ej. registro si la meta es trabajo
      + 3·recaida
      − 3·sobre_nivel       // estructura muy por encima del nivel
```

Ignorar: deslices autocorregidos en el mismo turno, errores con baja confianza, eventos con sospecha
de error de transcripción.

### 8.5 Cómo la memoria guía las charlas

Al iniciar sesión, el prompt de Claude recibe los patrones activos y sus contextos obligatorios.
Con enfoque "practicar lo pendiente" o si hay reto activo, Claude diseña la charla para que la
estructura sea **esencial a la tarea** (pasado → pedir una historia; condicional → dilema
hipotético), sin mencionarlo ni corregir.

---

## 9. Drills y repaso espaciado

### 9.1 Formatos

1. **5 frases** con la estructura: 5 situaciones distintas, el usuario produce la frase.
2. **Transformación:** "Convierte esta frase a present perfect".
3. **Mini-charla dirigida:** 2 min de conversación diseñada para forzar la estructura.
4. **Detecta el error:** frases con y sin el error; el usuario elige cuál está mal y la arregla.

### 9.2 Estructura de una sesión de práctica (~2 min)

- 3 ítems de la misma estructura (calentamiento).
- 2 ítems mezclados con otros patrones activos (interleaving).
- Corrección una por una. Si falla: explicación breve y un ítem nuevo equivalente (máx. 1 reintento).

Los drills registran eventos `drill_ok` / `drill_fail`. **No** bastan para Dominado.

### 9.3 Calendario

Repaso de cada patrón activo a los 1 → 3 → 7 → 21 días. Un patrón vencido:

- aparece como "2 min de práctica pendiente" en inicio (opcional), y
- se inyecta como estructura objetivo en la siguiente charla.

### 9.4 Repaso de palabras

Las palabras aprendidas vuelven con los días en el **repaso diario** de Hoy (§6.1, §17); sus cifras
y su lista están en Tu inglés › Palabras, que también lo empieza eligiendo la dirección. Entran
las terminadas en un capítulo de un libro y las pedidas con "¿Cómo digo…?"; nunca las marcadas
como "ya la sé". Las que usó el compañero no entran: no tienen traducción con la que preguntarlas.

- **Calendario (código, sin modelo):** cada palabra está en un escalón. Vuelve a los
  1 → 3 → 7 → 21 → 60 días del último repaso. Un acierto la sube un escalón, un fallo la baja uno.
  Cuenta una vez por ronda, también cuando se pregunta por los dos lados.
- **Una ronda:** antes de empezar se elige qué repasar. Primero, por esfuerzo: Rebeldes (3 fallos
  o más entre práctica y repaso, las mismas que se resisten), Ganadas a pulso (1 o 2) o A la
  primera (ninguno); los fallos nunca se borran, así que cuentan la historia de la palabra.
  Después, cuántas: 10, 20 o 40 como en el capítulo, o todas las de esa categoría, cada tamaño
  con su duración al ritmo del usuario. Por defecto, la categoría más difícil con palabras y el
  tamaño menor. "Repasar todo lo pendiente" junta las tres después de avisar cuántas palabras y
  minutos son. Dentro de la ronda van las más atrasadas, en orden aleatorio. Se elige inglés →
  idioma nativo, al revés, o ambos. En un solo sentido, cada palabra sale una vez.
- **Ambos:** cada palabra de un libro se pregunta por los dos lados en la misma ronda: primero
  todas de idioma nativo → inglés, el lado que más cuesta recordar, después cada una de inglés →
  idioma nativo, nunca la que se acaba de contestar mientras quede otra. Sube un escalón solo con los dos
  lados acertados; un fallo en cualquiera la baja uno y suma un solo fallo. Tras
  fallar el primer lado, el segundo se pregunta igual y no cuenta. Salir con un solo lado
  acertado la deja pendiente, como estaba. 10 palabras son hasta 20 preguntas: la barra y los
  minutos cuentan preguntas; el resumen, palabras. Las pedidas en una charla solo se preguntan
  hacia el inglés, una vez. Hoy las cuenta en su cola, partidas por esfuerzo.
- **Un fallo no reabre el capítulo.** Las respuestas del repaso se guardan aparte de las de la
  práctica: el capítulo sigue listo para leer.
- **Uso en conversación:** el compañero recibe hasta 5 palabras aprendidas, las más cercanas a
  olvidarse, para usarlas donde encajen, sin señalarlas. Al terminar la charla, el código marca
  como usada cada palabra aprendida que el usuario dijo sin que el compañero la acabara de decir.
  Un uso vale dos escalones: ningún ejercicio lo sustituye.
- **Fuerza:** nueva (escalón 0), asentándose (1–3), firme (4 o más: aguantó tres semanas). Se ve
  en la lista del capítulo, en el vocabulario del progreso y en Repaso.
- **Palabras que se resisten:** con 3 fallos entre práctica y repaso, la palabra vuelve antes
  (1 → 2 → 4 → 10 → 30 días). El usuario no deja notas ni trucos propios: la recuerda solo.
- **Encuentros al traducir:** en el texto en inglés de un capítulo, las palabras aprendidas van
  subrayadas con un color propio. No al traducir hacia el inglés, donde serían la respuesta.

### 9.5 Frases de cada palabra

En la práctica del capítulo y en Repaso cada palabra se pregunta con una frase del libro; el
repaso rápido antes de leer no cambia.

- **La tarjeta:** cada palabra se pregunta en una tarjeta enmarcada en el color de su tipo
  (sustantivo azul, verbo naranja, adjetivo verde, adverbio magenta, expresión violeta; el verbo
  frasal, naranja con el borde a trazos; sin tipo, gris). Arriba, una banda de ese color dice la
  dirección («Inglés → Español», el idioma de la respuesta más fuerte) y el tipo en mayúsculas. Un
  verbo trae bajo la banda sus cinco formas en fila (forma base, presente, pasado simple,
  participio pasado, forma -ing), la pedida rellena en naranja y las demás tenues: todas del mismo
  color porque todas son verbo. Junto al tipo, un verbo dice si es regular (una línea recta) o
  irregular (un zigzag), en las dos direcciones: con el tiempo el usuario sabe qué formas puede
  hacer por intuición. Lo decide el código con la lista cerrada de verbos irregulares del inglés
  (`books::irregular`), nunca el modelo: un verbo frasal es lo que es su verbo, y una forma base se
  busca solo entre formas base («found» en forma base es «fundar», regular). Una palabra que solo es el pasado de un verbo irregular, en una forma que nadie dijo, no lleva nada: puede ser otro verbo escrito igual («bore», aburrir). La palabra va grande y centrada sola; el botón de oírla cuelga a su
  lado, fuera de su ancho. La respuesta se escribe en el pie de la tarjeta. Una palabra con
  rivales se ve igual que cualquier otra: nada fuera de su etiqueta avisa de que tiene otros
  significados. En los pasos que la distinguen, el tipo de la banda lleva un aro.
- **La frase no pregunta nada:** se muestra solo la palabra, como se llama (su forma base, o la
  forma de un verbo que es palabra propia), y la etiqueta del tipo de palabra; eso basta para
  saber qué se pide. Lo que se acepta depende solo de lo que se ve antes de responder: la misma
  tarjeta acepta siempre lo mismo, salga la frase que salga. La frase es la primera pista (ver
  «Pista a petición») y sale completa tras responder. Solo la muestran desde el principio las
  palabras marcadas como ambiguas y las que tienen otro sentido del mismo tipo.
- **La palabra de la tarjeta es una palabra de su frase:** una palabra unida a otras con guion es
  una sola palabra, con su tipo y su significado («lichen-like», adjetivo, «parecido al liquen»),
  y no es la palabra que lleva dentro («lichen», sustantivo, «liquen»); las dos pueden
  aprenderse, cada una con lo suyo. Lo decide el código: lo que el modelo nombra por la palabra
  de dentro con la forma y el significado de la larga se guarda con el nombre de la larga; si la
  mirada a una palabra que su frase solo tiene dentro de otra dice que no encaja, la palabra pasa
  a llamarse como la larga, con su tipo y sus traducciones, y conserva respuestas y avance (si
  el capítulo ya tiene la larga, se queda como estaba). Las guardadas antes con el nombre de
  dentro se renombran al abrir, o pasan otra vez por la mirada. Una palabra tampoco se resalta
  ni se quita de una frase que solo la tiene dentro de otra.
- **Un sentido, no una frase:** cada palabra tiene un _sentido_, compartido por todos los
  capítulos de todos los libros: su significado general, con sus sinónimos. Lo decide el código
  al guardar la palabra: las que se llaman igual, son del mismo tipo y comparten una traducción
  (en cualquier género, número o forma) son un sentido, y lo que cualquier capítulo dijo vale en
  todos. Dos listas sin nada en común son dos sentidos hasta que la mirada a la palabra dice que
  son el mismo (recibe los otros sentidos de esa palabra y responde cuál es, o ninguno); se le
  pregunta una vez. Lo que una frase dice de la palabra y es un significado suyo en cualquier
  parte se suma al sentido (lo dice la segunda mirada a la frase) y se lista con los demás en «Se acepta»; lo que solo vale dentro de la
  frase se queda en ella. Una respuesta que «Tenía razón» da por buena se suma a la palabra. Las
  palabras guardadas antes reciben su sentido al abrir la app, sin pedir nada, y sus frases pasan
  una vez más por la segunda mirada.
- **La forma la dice la palabra mostrada:** un verbo se pide en la forma de su etiqueta (forma
  base, infinitivo; -ing, gerundio; pasado, cualquier pasado y persona; participio, en cualquier
  género y número), nunca en la que la traducción de una frase necesitó. El plural se pide solo
  si la palabra mostrada es plural; un adjetivo se pide en masculino singular. El otro número o
  género no es fallo, pero nunca es lo que se pide ni lo que se lista, y nunca se muestra una
  frase solo para decir el número, el género o el tiempo.
- **Palabras escritas igual con otro significado:** una palabra tiene _rivales_ cuando un
  capítulo, este u otro de cualquier libro, tiene una que se llama igual («found», fundar, y
  «found», encontró) con otro sentido: otro tipo de palabra, o el mismo tipo sin nada en común en
  lo que significa. Dos listas que comparten una traducción son el mismo sentido y no son
  rivales; una palabra que solo empieza como otra («boss», «boss fight») o comparte una forma con
  ella («feet», «foot») es otra palabra. Cómo se pregunta depende de si su etiqueta la distingue
  de cada rival: lo hace cuando son de otro tipo, o, dos verbos, cuando están en otra forma. Lo
  decide el código; un tipo o una forma que nadie dijo no distingue nada. En la práctica, el
  castigo y Repaso:
  - **Si la etiqueta la distingue**, en tres intentos:
    1. **Sola**, sin frase. Si responde con el significado de un rival, no es fallo: «También es
       correcta, pero no es la que busco».
    2. **Qué no es**: «"dando vueltas" es lo que significaba en "1. Strange Business"», con el
       nombre que la app da al capítulo (o el libro, si es otro), y si son de otro tipo, o verbos en
       otra forma, qué es cada uno (resaltado como en la banda, con la forma del verbo: «Aquí es un
       VERBO en forma -ing»), con un ejemplo y la pregunta que lleva a la respuesta («¿Cómo es?»;
       para un verbo en forma -ing, «¿Qué está haciendo?»). Acertar aquí es acierto con ayuda. Nunca
       se dan letras.
    3. **La frase** arriba, el último intento. Acertar con ella no es fallo ni acierto: la palabra
       no avanza y vuelve más adelante, con un consejo (mirar la etiqueta de la banda, o las
       palabras que la acompañan si los tipos coinciden). Fallar es fallo completo y se muestra la
       respuesta.
  - **Si la etiqueta no la distingue** («bug», bicho, y «bug», error de programa, los dos
    sustantivos), la palabra sola no tiene una única respuesta. Nada en la tarjeta dice el
    sentido: el usuario lo deduce leyendo. Por eso se pregunta siempre con una **frase corta**,
    las palabras de su frase que fijan el significado, y nunca sola, tampoco cuando vuelve. **La
    frase manda:** no hay palabra suelta arriba; la frase se lee en grande donde iría la palabra,
    y la palabra pedida va dentro, más grande y en una pastilla rellena del color de su tipo. Un
    verbo frasal que su objeto parte va en sus dos piezas («**pull** a menu **up**»). Una frase
    que no puede resaltar la palabra nunca manda: la palabra va arriba y la frase debajo. Lo
    que se acepta son los significados del sentido de esa frase, nunca cómo quedó traducida en
    ella. Las palabras que fijan el significado las marca el modelo en la segunda mirada a cada
    frase (de una a tres, y el código guarda solo las que la frase tiene fuera de la palabra); de
    la palabra a la última de ellas, como mucho 8 palabras. Sin ellas, o más lejos, la frase corta
    son la palabra y las 2 palabras a cada lado. Dos intentos:
    1. **Con la frase corta.** Acertar es un acierto normal. Si responde con el significado de un
       rival: «También es correcta, pero no es la que busco. Lee la frase completa.». No hay paso de
       «qué no es»: más intentos llevarían a la respuesta por descarte.
    2. **La frase completa**, el último intento. Acertar con ella no es fallo ni acierto:
       «Correcto, con ayuda de la frase completa. Volverá para que la aciertes solo con la frase
       corta.». Fallar es fallo completo.
       Cualquier error dentro de los intentos pasa al siguiente. La frase se muestra siempre tras
       responder, y por eso cuenta como vista: la próxima vez sale otra del banco.
- **Un significado en todos los capítulos:** una palabra significa lo mismo en cada capítulo
  que la tiene con el mismo sentido, y lo que se acepta es lo que ese sentido significa. Cada
  frase guarda el capítulo cuyo sentido muestra. Practicar o castigar un capítulo solo usa frases
  suyas; Repaso usa frases de cualquier capítulo. Una palabra terminada en un capítulo no se
  guarda al preparar otro si es del mismo sentido; escrita igual con otro sentido («bug», bicho,
  aprendida; «bug», error) sí es una palabra por aprender.
- **«Ya la sé» es de un sentido:** marcar una palabra la da por sabida en el sentido que tiene
  ahí, en todos los capítulos y libros que la tienen con ese sentido, y ningún capítulo
  preparado después la guarda. Escrita igual con otro sentido, o como otro tipo de palabra,
  se sigue pidiendo. La marca guarda el tipo de palabra y lo que significa: sobrevive a su
  libro y reconoce la palabra en uno nuevo. La lista de palabras sabidas muestra lo que
  significa cada una y se deshace por sentido. Una marca anterior a esto vale para los sentidos
  que la palabra tenía entonces; si ningún capítulo la tenía, para el primero que llegue.
- **Dos sentidos que resultan ser uno:** cuando la mirada une dos sentidos y uno estaba
  terminado o sabido, las palabras del otro que nadie ha respondido salen de sus capítulos, como
  si la mirada hubiera llegado antes. Una palabra ya empezada se queda.
- **Banco por palabra y capítulo:** frases reales de su capítulo que tienen la palabra una sola
  vez (las busca el código), y, solo para las palabras con un rival que su etiqueta no
  distingue, 5 que Claude escribe con el significado de ese capítulo, cada una con la palabra una
  sola vez: son las únicas que necesitan una frase a la vista. Cuando un capítulo trae el primer rival de una palabra, se escriben para las
  dos; con un tercer significado, solo para el nuevo. Las palabras pedidas en charlas no tienen
  libro y se preguntan sin frase.
  Cada frase escrita tiene que llevar a la misma traducción que la del libro, igual de seguro, con otro ejemplo: el modelo recibe lo que la palabra significa en los otros capítulos y cada frase descarta todos esos significados, con las palabras que deciden a lo sumo a tres palabras de ella, para que la frase corta también lleve sola a la traducción. La segunda mirada rechaza una escrita que pueda leerse con otro significado. Una palabra que su etiqueta no distingue se pregunta solo con frases cuya frase corta fija el significado (mientras tenga alguna), y la reposición cuenta solo esas.
- **Una vez por capítulo, y más cuando se acaban:** en cada capítulo la palabra recibe 1 frase
  suya y, si tiene un rival que su etiqueta no distingue, se piden sus 5 escritas. Cada frase se usa como mucho 2 veces (una
  pregunta es un uso, también la que se acierta solo con la frase). Cuando a las frases de ese
  significado les quedan 4 usos o menos, se piden otras 5 en segundo plano, antes de que se
  acaben: se mira tras cada respuesta, y también al abrir el capítulo o Repaso. Como mucho 3 tandas por palabra en 12 horas, la primera incluida, y como mucho 30 frases escritas por significado en total: pasadas esas, no se escribe ninguna más. Entonces rotan: siempre sale, al azar, una de las vistas menos veces, nunca en un orden. Si aun así se acaban, sale la usada menos veces, y si no hay ninguna, la del libro; la pregunta nunca espera a que lleguen. Nunca se repite la frase de la vez anterior,
  ni una ya vista en la misma sesión, mientras haya otra. Las nuevas se piden distintas de las que
  ya tiene (se le pasan al modelo para evitarlas). Siempre sale una de las vistas menos veces, al azar. Lo demás no se vuelve a
  pedir, aunque se rechazara o se marcara como malo. Se prepara en segundo
  plano al abrir el capítulo y al entrar en Repaso, unas 10 palabras por petición, y cada
  respuesta se guarda al llegar. Una palabra sin frase se pregunta como antes. Las frases
  guardadas antes quedan atadas al capítulo cuyo texto o significado muestran; las que no se
  pueden atribuir se retiran.
- **Se practica con las frases listas:** al abrir un capítulo o Repaso se preparan las frases que
  falten o que una actualización dejó para revisar otra vez; mientras tanto «Practicar», el
  repaso rápido y «Empezar» esperan con un aviso que dice cuántas palabras tienen ya frase y
  cuántas frases hay («Frases listas: 12 de 20 palabras · 58 frases»). Si la preparación falla, se puede
  practicar igualmente y un aviso lo dice: las palabras sin frase se preguntan sin ella.
- **Borrar un libro:** se van sus frases, salvo la frase con la que se aprendió cada palabra que
  se queda y las escritas para ella; el historial de repaso no cambia. Su texto no se vuelve a
  leer. Borrarlo para siempre lo quita todo.
- **El modelo etiqueta, el código decide:** Claude solo dice qué es la palabra en la forma que
  tiene en cada frase y traduce la frase. Se guarda si la pista no contiene la palabra en inglés.
  Después una segunda petición la revisa; solo se usa si la da por buena. Lo rechazado se recuerda
  para no volver a pedirlo. La pista tiene que significar la palabra por sí sola: «llama» para
  «wisp» en «a wisp of fire» nombra la frase, no la palabra, y se rechaza. Las frases ya dadas por
  buenas cuya pista no se parece a ninguna traducción de su palabra pasan otra vez por esa revisión. Las frases que Claude escribió antes de este cambio se conservan.
- **Gasto:** con una sola frase, la palabra se pregunta siempre con ella. En un banco anterior de
  varias, cada frase se gasta a las 2 respuestas, acierte o falle: la primera vez sale la del
  propio capítulo; después, al azar entre las no gastadas; gastadas todas, vuelve la menos vista.
- **Una forma que niega no es una forma:** «was not fond of» no es una forma de «be fond of»: sus
  traducciones dirían lo contrario. Vale cuando la palabra ya niega («couldn't help but» para
  «can't help but»). No se guarda al preparar un capítulo, y las guardadas antes se retiraron con
  sus frases.
- **Inglés → nativo:** la palabra como se llama. Vale cualquiera de los significados de su
  sentido, en la forma que dice la palabra. «Se acepta» los lista todos, siempre los mismos para esa tarjeta, también los sinónimos que las frases sumaron al sentido: lo que se acepta se muestra. Al mostrarse la frase, la palabra va resaltada y, si lo que la frase dice por ella
  no es ninguno de los listados, se señala como nota («En esta frase: similares al liquen»):
  cómo quedó ahí, nunca lo que se pedía. Si es el infinitivo de un verbo pedido en otra forma, la
  nota lo dice («En esta frase va en infinitivo: disolverse») y no se resalta: tras un fallo, lo
  resaltado es lo que se acepta. La palabra en otra forma que la pedida no es respuesta todavía:
  el aviso ámbar nombra la forma pedida («la pido en forma -ing: el gerundio»), nunca la frase, y
  esa forma se rodea en la fila de formas. «Gerundio» e «infinitivo» van con subrayado punteado y,
  al señalarlos, dicen en pocas palabras llanas qué son, con ejemplos que nunca son la palabra
  pedida; solo a quien aprende desde el español, cuyas terminaciones nombran. Un verbo que es palabra propia en una forma se lista en
  esa forma con las traducciones que ya se dijeron en ella; un sinónimo que otro capítulo sumó
  al sentido y nadie dijo aún en esa forma no se lista, y vale en cualquier forma menos la base.
  Una forma escrita sin su acento sigue siendo esa forma («respondi», «respondio»), salvo que
  el usuario haya pedido que la ortografía cuente.
- **Nativo → inglés:** se muestran hasta 4 significados del sentido, en la forma de la palabra
  («juró»), y se pide esa palabra. Vale en cualquier forma que el libro la escriba; de un verbo
  que es palabra propia en una forma, solo esa: su forma base no se guarda, con aviso ámbar y un
  segundo intento, que cuenta como acierto con ayuda o como fallo. Un pronombre reflexivo no
  cuenta. Al mostrarse la frase, lleva un hueco si escribe la palabra como se llama.
- **Otra palabra para lo mismo:** un fallo solo cuenta si lo mostrado decía qué palabra se pedía.
  Nativo → inglés, otra palabra inglesa que también traduce lo mostrado («ideas» cuando se busca
  «notions») no se guarda: aviso ámbar «es correcto, pero busco otra palabra», la frase con hueco
  y la primera letra de la palabra, y un segundo intento como el de la otra forma. Cuáles lo son
  lo lista la segunda mirada de cada frase, y lo dicen las demás palabras del aprendiz que
  comparten traducción; vale con frase o sin ella, en la práctica y en el repaso diario. Las
  frases guardadas antes se etiquetan una vez, en la siguiente pasada que da frases. La lista es
  de palabras inglesas: las frases cuya lista traía palabras del idioma del aprendiz («hebra»,
  «jirón» para la pista de «wisp») se etiquetan otra vez.
- **La traducción preferida va primero:** las traducciones de una palabra se muestran con la que el
  aprendiz más escribe al acertar inglés → nativo delante (práctica, repaso antes de leer y repaso
  diario, en cualquier capítulo). Solo se reordenan las que el capítulo trajo al prepararse: una
  respuesta que no es ninguna de ellas (parecida, o aceptada por «estaba bien») no cuenta ni se
  lista. Con artículo, en otro número o en otra forma del verbo cuenta para su traducción. Los
  empates conservan el orden del libro. No se guarda nada: se lee de las respuestas cada vez.
- **Tras responder:** la frase completa con audio, su traducción y si es del libro o un ejemplo.
  «Frase mala» la descarta para siempre y deshace esa respuesta; solo sobre la última respuesta
  de la sesión y no sobre una ya llevada a «Tenía razón».
- «Tenía razón» se juzga sobre la palabra como se mostró; la frase va de contexto. Lo que
  da por bueno vale para esa palabra desde entonces, salga la frase que salga.
- **Pista a petición:** el botón «Pista» o Alt+H desde el campo. La hace el código, sin pedir
  nada a Claude. La primera muestra la frase: la del banco con la que se pregunta o, si aún no
  tiene, la de su capítulo (con hueco si la respuesta es la palabra). La segunda, cuántas letras
  tiene la respuesta. Cada una siguiente da una letra más, nunca la última. Una palabra que ya
  muestra su frase, o que no tiene ninguna, empieza por la cantidad de letras. Un acierto tras
  cualquier pista, también la de la frase, se marca en ámbar, como acierto con ayuda; cuenta
  igual que un acierto limpio para el avance de la palabra. En práctica y en Repaso; no en el
  repaso rápido antes de leer.
- **Teclas:** Alt+N desde el campo es «No lo sé». Cada botón muestra su tecla (Alt+N, Alt+H).

### 9.6 Repaso extra de un capítulo

Practicar nunca se niega. Una sesión se elige en ambas direcciones, inglés → idioma nativo o al
revés, y las tres se ofrecen siempre.

- **Con algo pendiente** en la dirección elegida, la sesión pregunta las palabras que deben algo
  en ella, como siempre.
- **Sin nada pendiente**, es un repaso extra: entran todas las palabras del capítulo, terminadas
  incluidas, menos las marcadas como "ya la sé". La pantalla lo avisa en una línea al elegirla.
  "Ambas" solo es repaso extra cuando ninguna de las dos direcciones debe nada.
- **Qué cuenta:** dentro del repaso extra cada palabra pide dos aciertos seguidos por dirección,
  contados solo con las respuestas de esa sesión. Las respuestas se guardan como las demás: un
  fallo deja la palabra debiendo esa dirección, y si estaba terminada vuelve a estar abierta.
- Un capítulo listo para leer conserva el botón «Practicar» junto al repaso rápido, y el resumen
  de una sesión ofrece «Continuar» aunque no quede nada abierto.
- **Cortar una sesión:** dentro de ella, «Terminar» la cierra donde está; cada respuesta queda
  guardada, su resumen la cuenta y «Continuar» vuelve a elegir el tamaño. La X sale sin cerrarla:
  al volver, «Practicar» ofrece «Seguir» (Enter) o «Empezar otra», que la cierra igual y lleva a
  elegir el tamaño.
- **Fallo en el repaso rápido:** la palabra vuelve a la práctica desde cero, debiendo dos aciertos
  seguidos en las dos direcciones: primero inglés → idioma nativo y, terminada esa, al revés.

### 9.6.1 Repaso de castigo

Una palabra que se resiste para la práctica hasta grabarla. Las reglas viven en
`books/penalty.rs`; qué castigo toca se cuenta desde las respuestas (`db/penalty.rs`).

- **Disparo:** 3 fallos seguidos de la misma palabra en práctica, en cualquier dirección; «No lo
  sé» cuenta como fallo y un acierto rompe la racha. El repaso rápido no dispara castigos. Los
  fallos anteriores a esta función no cuentan.
- **Cuándo se ve:** tras el tercer fallo, al pulsar «Siguiente». La ventana entera cambia a un tema
  nocturno propio (en claro y en oscuro) y abre con la palabra, la escalera de niveles y lo que
  pide. Mientras está pendiente no se pregunta nada más: responder otra palabra, pedir pista o
  «Ya la sé» se rechazan.
- **Qué pide:** la palabra como la tiene su capítulo, N veces al inglés y N al español, en un
  orden al azar que nunca alterna uno y uno; los puntos de avance solo dicen la dirección de lo
  ya respondido. Sin pistas ni «Estaba bien». La palabra en otra forma, o otra palabra válida, da
  un segundo intento sin reiniciar. Sus respuestas no son respuestas de la palabra: superar un
  castigo no termina ni domina nada.
- **Fallo:** la serie vuelve a la primera, en un orden nuevo, en el mismo nivel; la pantalla dice
  por dónde iba.
- **Niveles:** 3, 6, 12 y 24 por dirección. Cada racha nueva sube un nivel; en 24 se repite 24.
- **Bajar:** una sesión limpia es la primera respuesta a la palabra en una sesión (práctica o
  repaso rápido), correcta, sin pista y al primer intento. Dos seguidas, en días distintos del
  alumno, bajan un nivel; un fallo reinicia la cuenta. En 0 la palabra queda libre.
- **Cortar a medias:** «Terminar» cierra la sesión; el castigo abre la siguiente desde la primera.
  Un «Estaba bien» aceptado o una «Frase mala» que quite el fallo antes de empezar lo deshace;
  empezado, se termina.

### 9.7 Estructuras

**Estructuras** es escribir frases con una estructura hasta que salga sola en una conversación.
Vive en tres sitios, según para qué se busque (§17): las del capítulo en **Libro › Escribir**, las
que toca repasar en **Hoy**, y el catálogo entero con la **sesión libre** y las sesiones en pausa
en **Tu inglés › Estructuras**. No corrige errores del usuario: practica estructuras de un
catálogo fijo.

- **Catálogo (código):** 36 estructuras, 12 por nivel (básico, intermedio, avanzado), en
  `src-tauri/src/structures/`. El menú es una sola pantalla con todas; el filtro de nivel es
  opcional y arranca en «Todas». El nivel del perfil no limita lo que se ve.
- **Sesión:** 10, 20, 40 o 60 frases. Con estructuras elegidas practica esas; sin elegir, todas las
  de la lista. El primer 30 % (mínimo 3) calienta con una sola estructura; el resto recorre todas
  una y otra vez, cada vuelta en otro orden.
- **Consigna (código, sin modelo):** estructura y palabra, o estructura y tema; nunca las tres
  cosas, que juntas no dejan una frase natural que escribir. Con palabra, la frase trata de lo que
  el usuario quiera; sin palabra, de un tema, que sale de los intereses del perfil y de una lista
  fija. La palabra, del vocabulario del capítulo abierto por última vez y del aprendido en los
  libros más cerca de olvidarse, de cualquier categoría (sustantivo, verbo, adjetivo, adverbio,
  expresión); nunca una marcada como "ya la sé" ni una de categoría «otra». Sin palabras vistas, la
  consigna va sin palabra. Las palabras pedidas en charlas no entran: no son de ningún libro. Al
  pasar el cursor, la palabra dice su categoría y sus traducciones, leídas del libro cada vez;
  lleva el color de su categoría.
- **La palabra tiene que caber en la estructura (código):** la pasiva y el causativo se construyen
  sobre un verbo con objeto, así que solo piden verbos y phrasal verbs transitivos; si no hay
  ninguno, van sin palabra y con tema. El resto de estructuras admite cualquier categoría. Que un
  verbo lleva objeto lo etiqueta el modelo al preparar el capítulo; a los guardados antes se les
  pregunta en segundo plano, con las palabras sin categoría, y mientras no se sepa no se piden en
  esas dos estructuras.
- **«No encaja»:** junto a la palabra, un botón la quita de esa frase. La frase pasa a pedirse con
  su tema y sin palabra, y no pierde nada: no cuenta como «falta la palabra».
- **La forma se esconde:** en el calentamiento la fórmula está a la vista, a la derecha; después
  hay que pedirla («Ver la forma», Alt+H). Se escribe siempre a la izquierda.
- **El modelo etiqueta, el código decide:** una petición por frase dice si usa la estructura, si
  está bien formada, si usa la palabra y si hay un desliz fuera de ella, con una explicación corta y
  una frase modelo. El veredicto lo pone el código: rojo sin la estructura bien formada o sin
  respuesta; ámbar si falta la palabra, se miró la forma tras el calentamiento o hay un desliz;
  verde en otro caso.
- **Un fallo vuelve una vez**, al final de la sesión, con otro tema y otra palabra.
- **Pausar y terminar:** bajo la sesión hay siempre dos botones. Una sesión dejada queda en pausa
  en el menú, para continuarla o terminarla; una sin nada escrito no se guarda. El resumen dice
  cómo fue cada estructura, la más floja primero, y ofrece siempre otra sesión.
- **Fuerza y calendario:** se cuentan de las sesiones terminadas. Una estructura con al menos el
  80 % de sus frases sin fallo sube un escalón y vuelve a los 1 → 3 → 7 → 21 días; si no, baja uno.
  Nueva (escalón 0), asentándose (1–2), firme (3 o más). Nunca "dominada": eso solo se gana en
  conversación (§8.2). El análisis de una charla todavía no reconoce estructuras del catálogo, así
  que usarla hablando no sube su fuerza.
- **En las charlas:** con enfoque "practicar lo pendiente", la estructura practicada más vencida va
  al compañero como estructura objetivo, sin nombrarla: una como mucho, y solo si los patrones
  activos dejan sitio (menos de 3 objetivos).
- **Estructuras del capítulo:** la pestaña Escribir del capítulo ofrece buscarlas; al pedirlo, el
  modelo lee hasta 6 trozos del capítulo y etiqueta qué estructuras del catálogo aparecen, con una
  frase de ejemplo cada una. El código cuenta, ordena y guarda; no se vuelve a leer. Un ejemplo
  solo se muestra si está en el texto, letra por letra. La sesión practica las 5 más usadas, con
  las palabras de ese capítulo, y por eso pide el capítulo preparado.

### 9.8 Oído

**Oído** es la pestaña **Escuchar** del capítulo en Libro (§17): entrena el oído con el libro que
se está leyendo. Todo lo decide el código: no se le pide nada al modelo y no gasta tokens. Necesita
la voz descargada (§12); sin ella, la pestaña solo ofrece descargarla.

- **Pestaña Escuchar:** los dos caminos del capítulo en el que se está (oírlo leído y el dictado),
  los dictados en pausa y las palabras que más se escapan. La velocidad que ya se entiende y cómo
  va cada una se ven en Tu inglés › Tiempo.
- **Tres velocidades**, cada una un nivel: lenta (0,75), normal (1,0) y rápida (1,25). Son síntesis
  reales del motor, no audio estirado.
- **Escuchar el capítulo:** la voz lo lee frase a frase, con las mismas frases que se traducen. La
  que suena va resaltada; un clic en una frase salta a ella, y hay frase anterior y siguiente. Se
  guarda dónde se iba y se sigue desde ahí; oído hasta el final, vuelve al principio. «Solo oír»
  oculta el texto. Las palabras aprendidas van subrayadas, como al traducir (§9.4).
- **Dictado:** hasta 10 frases del capítulo de 6 a 14 palabras, elegidas por código; primero las
  nunca dictadas. La frase solo se oye: no llega a la pantalla hasta responder. Se escribe a la
  izquierda y se escucha a la derecha.
- **Comparación (código):** palabra por palabra contra la frase del libro. No cuentan mayúsculas ni
  puntuación; una contracción vale por sus palabras («don't» = «do not»), salvo «'s» y «'d», que
  pueden ser dos cosas. Una palabra de más también es un fallo.
- **Veredicto:** verde con la frase entera y hasta dos escuchas; ámbar entera pero con ayuda (más
  de dos escuchas, o bajar la velocidad después de oírla); rojo si falta o sobra una palabra. Tras
  responder se ve la frase con las palabras falladas marcadas y se puede oír otra vez.
- **Qué significaba:** tras responder, bien o mal, debajo de la frase llega su traducción a la
  lengua del usuario: su línea en la versión del párrafo que guarda la traducción del capítulo
  de vuelta al inglés, escrita la primera vez que hace falta. No retrasa el veredicto; si no llega, no se muestra.
- **Cambiar de velocidad:** antes de oír la frase es libre en los dos sentidos. Después, bajar es
  una pista: el acierto sale en ámbar y la frase cuenta para la velocidad más lenta a la que se oyó.
  Sin oírla, cuenta para la velocidad elegida.
- **Un fallo vuelve una vez**, al final del dictado.
- **Pausar y terminar:** bajo el dictado hay siempre dos botones. Uno dejado queda en pausa en el
  menú; uno sin nada respondido no se guarda.
- **Sin puntos.** Lo que dice cómo va el usuario es la **velocidad que ya entiende**: la más rápida
  en la que oyó al menos el 90 % de las palabras en sus últimas 30 frases a esa velocidad (con 10
  frases como mínimo). Cada velocidad tiene su barra y nunca se mezclan; las que ya son del usuario
  llevan una marca.
- **La app propone, el usuario decide:** un dictado con menos del 60 % de las palabras sugiere una
  velocidad más lenta; las últimas 20 frases entendidas a una velocidad sugieren la siguiente. El
  resumen deja elegir la velocidad del próximo. El menú ofrece la velocidad por encima de la que ya
  se entiende.
- **Refuerzo, aparte de Repaso:** una palabra fallada al oído 3 veces entra en refuerzo. Cada
  dictado reserva hasta 3 de sus frases para frases de cualquier capítulo del libro que la
  contienen. Sale al oírla bien 3 veces seguidas; un fallo reinicia la cuenta. Como mucho 5 palabras
  a la vez, las más falladas. Un fallo al oído nunca entra en Repaso ni reabre un capítulo, y el
  dictado no hace «dominada» ninguna palabra (§8.2).

---

## 10. Métricas por sesión

Calculadas en código a partir de los turnos (las de complejidad y errores las aporta el análisis):

| Métrica                                       | Fuente         |
| --------------------------------------------- | -------------- |
| Minutos de habla                              | VAD / palabras |
| Palabras del usuario y % del total            | Turnos         |
| Palabras por turno                            | Turnos         |
| Variedad léxica (MTLD)                        | Código         |
| Errores por 100 palabras (globales y locales) | Análisis       |
| Cláusulas por oración, % subordinadas         | Análisis       |
| Velocidad de habla y pausas                   | Solo voz       |

Voz y texto no se comparan entre sí (la escritura da más precisión, el habla más complejidad):
las tendencias se muestran separadas por modo. Tendencias sobre ≥5 sesiones.

---

## 11. Hábito y progreso

- **Racha suave:** días con al menos 1 sesión; 2 "días libres" por semana que no rompen la racha.
- **Recordatorio diario:** notificación de escritorio a la hora elegida; desactivable.
- **Mapa de progreso:** patrones por estado (dominados vs activos), minutos de habla por semana,
  nivel CEFR estimado en el tiempo, colección de mejores frases, vocabulario aprendido.
- **Eliminar una charla:** desde la lista de charlas, con confirmación. Se van sus turnos, audio,
  feedback, vocabulario y mejor frase; deja de contar en minutos, CEFR, racha y patrones. Un patrón
  visto solo en ella desaparece, un foco que solo ella abrió vuelve a detectado y el resto se
  recalcula como tras un "No estoy de acuerdo".
- **Rotación anti-novedad:** si el usuario repite el mismo modo 4 sesiones, el inicio sugiere otro.

---

## 12. Voz a texto

- **Local por defecto**, en Rust, con parakeet.cpp (MIT) cargado en tiempo de ejecución. Modelos:
  **Parakeet TDT 0.6B v3** (multilingüe, 742 MB, CC-BY-4.0), con pista de idioma `auto` para que
  una palabra en el idioma nativo salga legible, y **Parakeet TDT-CTC 110M** (solo inglés, 143 MB).
- Ningún modelo viene instalado ni elegido. En la interfaz esto es **Hablar**, uno de los dos
  interruptores de voz (el otro es **Escuchar**, texto a voz), iguales en Charla, en Ajustes y en
  el onboarding: activarlo descarga el modelo y lo deja en uso de una vez; apagarlo deja la app en
  solo texto sin borrar el modelo, y así se queda tras reiniciar. Elegir otro modelo está en
  Ajustes, plegado. En la conversación el micrófono está siempre en el mismo sitio: apagado, lo
  dice y se activa desde ahí.
- Descarga única del modelo, con tamaño visible y verificación sha256. Opción de API en la nube
  para equipos lentos (v2).
- **Riesgo:** los modelos de voz tienden a "limpiar" lo dicho. Medido en H0 con voz sintética
  (Piper TTS, no un acento real): "Yesterday I go to the store and buy two apple" salió literal en
  ambos modelos (110M: 71 ms; v3: 948 ms). Mitigación restante: guardar el audio y marcar
  `asrSuspect` en el análisis.
- **Mezcla de idiomas:** resuelta con el modelo v3 multilingüe.
- **Captura de audio en Rust** (crate `cpal`), no en el webview: `getUserMedia` en WebKitGTK (Linux)
  es poco fiable.
- Audio guardado localmente (WAV 16 kHz mono 16 bits), borrable por sesión o en bloque desde ajustes.

### Texto a voz

- **Local, en CPU**, con Kokoro 82M (pesos Apache-2.0, 367 MB) sobre sherpa-onnx (Apache-2.0),
  enlazado en el binario. Una descarga opcional desde ajustes, con tamaño visible y sha256; sin
  ella la app no habla.
- **Solo se lee inglés:** las líneas del compañero en la conversación (nunca las del usuario) y,
  en los libros, la palabra y su frase. Preguntada hacia el inglés, la palabra es la respuesta:
  se lee cuando el veredicto la muestra, no antes.
- **En Oído (§9.8)** lee un capítulo entero, frase a frase, y las frases de un dictado, a tres
  velocidades. Mientras suena una frase se sintetiza la siguiente, para que no haya espera entre
  ellas. Lo ya dicho se recuerda por voz, velocidad y texto.
- **Escuchar** enciende y apaga la lectura automática al aparecer; apagado, queda el botón para
  oír cada línea a petición. La conversación muestra si está activado. Cuatro voces, americanas y
  británicas; la primera sigue la variante del perfil.
- Reproducción en Rust (`cpal`), frase a frase según se sintetiza. Empezar a grabar la calla.

---

## 13. Conexión a Claude

Una interfaz `Provider` en el sidecar con dos implementaciones:

| Modo              | Implementación                                                                                      | Credenciales                              |
| ----------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| API key           | `@anthropic-ai/sdk` (Messages API) directo                                                          | Key en el llavero del sistema (keyring)   |
| Claude Code local | `@anthropic-ai/claude-agent-sdk` con `pathToClaudeCodeExecutable` apuntando al `claude` del usuario | Las de su instalación; Ogmios no las toca |

Por qué dos caminos: en modo API no hace falta empaquetar el binario de Claude Code (mantiene la app
ligera, que es la razón de usar Tauri) y la Messages API da control directo de caché y salida
estructurada. La interfaz deja la puerta abierta a Ollama en el futuro.

Configuración del modo Claude Code (verificar en Hito 0):

- `systemPrompt`: string propio (reemplaza el de Claude Code).
- `settingSources: []`: no carga CLAUDE.md ni ajustes del usuario.
- `tools: []`: sin herramientas de archivos ni shell. **No verificado** que quite todas.
- `includePartialMessages: true` para streaming.
- Sesión: guardar `session_id` y reanudar con `resume`.

**Un solo modelo** para charla, análisis y drills, elegido por el usuario. La lista no está fija en
la app: se pide al proveedor (`supportedModels()` de Claude Code, con nombre y descripción; o
`/v1/models` con la API key, solo nombre y sin los que no admiten salida estructurada). Default:
la familia Sonnet. Si el modelo guardado ya no está en la lista, pasa al más nuevo de su familia.

**Esfuerzo de razonamiento** opcional, entre los niveles que el modelo admite, para todas las
llamadas. Sin elegir (automático): charla con esfuerzo bajo, análisis y drills con esfuerzo
medio. Sonnet 5.5, Opus 5.5 y Fable no permiten apagar el razonamiento; Haiku no admite esfuerzo
y va sin razonamiento. Con la API key no se envía un esfuerzo que el modelo no admite.

---

## 14. Arquitectura

```
┌────────────────────────── Tauri app ──────────────────────────┐
│  Webview: React + TypeScript + Tailwind CSS + i18next         │
│     │ invoke / events                                         │
│  Rust core                                                    │
│   ├─ db: SQLite (rusqlite), migraciones                       │
│   ├─ audio: cpal → VAD → STT (sherpa-onnx)                    │
│   ├─ memory: estados, priorización, calendario (determinista) │
│   ├─ metrics: palabras, MTLD, minutos de habla                │
│   ├─ notifications, keyring, descarga de modelos              │
│   └─ sidecar manager ──stdio JSON-lines──┐                    │
│                                          ▼                    │
│  Sidecar "ogmios-agent" (TS compilado con bun --compile)      │
│   └─ Provider: Messages API | Agent SDK (claude del usuario)  │
└───────────────────────────────────────────────────────────────┘
```

Reglas:

- **Rust es el dueño de los datos.** El sidecar no toca SQLite: recibe el contexto en cada llamada y
  devuelve texto o JSON.
- **El modelo etiqueta, el código decide.** Estados, prioridades y calendario son código probado.
- Sidecar declarado con `externalBin` de Tauri, un binario por plataforma.

### 14.1 Protocolo sidecar (JSON-lines por stdio)

| Método            | Entrada                                                           | Salida                                 |
| ----------------- | ----------------------------------------------------------------- | -------------------------------------- |
| `chat.start`      | perfil, setup, patrones activos, reto                             | `session_ref`, primer mensaje (stream) |
| `chat.turn`       | `session_ref`, texto del usuario                                  | deltas de texto (stream)               |
| `help.translate`  | texto en L1, contexto                                             | 1–3 opciones en inglés                 |
| `analyze`         | transcript completo (said/sent), patrones existentes, nivel, meta | JSON `Analysis`                        |
| `report.compose`  | patrones elegidos por Rust, análisis                              | JSON de tarjetas en idioma nativo      |
| `drill.generate`  | patrones, formato                                                 | ítems                                  |
| `drill.grade`     | ítem, respuesta                                                   | correcto/incorrecto + explicación      |
| `provider.check`  | modo, modelo                                                      | ok / error legible                     |
| `structureGrade`  | estructura, palabra pedida y su categoría, frase del usuario      | etiquetas + explicación + frase modelo |
| `structureDetect` | catálogo, un trozo de capítulo                                    | estructuras halladas, con un ejemplo   |

### 14.2 JSON `Analysis` (resumen)

```ts
type Analysis = {
  errors: {
    turn_id: string;
    original: string; // fragmento exacto
    corrected: string;
    kind:
      | "grammar_rule"
      | "lexical"
      | "collocation"
      | "word_order"
      | "register"
      | "pronoun"
      | "other";
    global: boolean; // impide entender
    pattern: { existing_id?: string; new_key?: string; description: string };
    confidence: number; // 0–1; < 0.6 se descarta
    asr_suspect: boolean; // posible error de transcripción
  }[];
  correct_uses: { turn_id: string; pattern_id: string }[]; // contextos obligatorios bien usados
  missed_contexts: { turn_id: string; pattern_id: string }[];
  edits: {
    turn_id: string;
    type: "asr_fix" | "self_correction";
    pattern_hint?: string;
  }[];
  could_have_said: {
    turn_id: string;
    original: string;
    better: string;
    why: string;
  }[];
  native_rewrite: {
    original: string;
    rewrite: string;
    notes: { from: string; to: string; why: string }[]; // el reporte muestra 3 como máximo
  };
  strengths: { text: string; evidence_turn_ids: string[] }[];
  best_sentence_turn_id: string;
  complexity: { clauses_per_unit: number; subordination_ratio: number };
  cefr_rubric: {
    range: string;
    accuracy: string;
    fluency: string;
    interaction: string;
    coherence: string;
  };
  profile_facts: string[];
  challenge_check?: { achieved: boolean; evidence_turn_ids: string[] };
};
```

El modelo recibe la lista de patrones existentes y debe reusar `existing_id` antes de crear uno
nuevo (evita duplicados).

---

## 15. Modelo de datos (SQLite)

```
profile(id, name, native_lang, ui_lang, goal, variant, reminder_time, model, provider_mode, created_at)
profile_facts(id, text, source_session_id, created_at, deleted)
interests(id, label)

sessions(id, started_at, ended_at, topic, level, mode, personality, focus_mode, target_minutes,
         speech_minutes, user_words, claude_words, estimated_cefr, report_json)
turns(id, session_id, idx, role, said_text, sent_text, audio_path, speech_seconds, words, created_at)

patterns(id, key, description_l1, kind, rule_based, state, first_seen_session, last_seen_session,
         state_changed_at, next_review_at, review_step, priority_cache)
pattern_events(id, pattern_id, session_id, turn_id,
               kind /* error|correct_use|missed_context|self_corrected (histórico, sin peso)|drill_ok|drill_fail */,
               disputed, created_at)

drills(id, pattern_ids, format, items_json, results_json, created_at)
vocab(id, l1_text, en_options, chosen, session_id, created_at)
best_sentences(id, session_id, turn_id, text)
challenges(id, session_id_created, pattern_id, text, target_count, achieved_session_id)
streak_days(date, sessions, freeze_used)
settings(key, value)
word_penalties(word_id, rung, clean, clean_on, since_seq, trigger_seq, position, restarts, sitting_id)

structure_sittings(id, size, chapter_id, started_at, finished_at)
structure_items(sitting_id, idx, structure, topic, verb, verb_source, warm, retry_of,
                answer, peeked, verdict, explanation, better, answered_at)
chapter_structures(chapter_id, structure, count, example)
chapter_structure_scans(chapter_id, scanned_at)
book_chapters(…, opened_at)
archived_books(book_id, archived_at)

listening_places(chapter_id, sentence, updated_at)
dictation_sittings(id, chapter_id, pace, started_at, finished_at)
dictation_items(sitting_id, idx, sentence, reinforces, retry_of, listens, first_pace, pace,
                answer, verdict, right, total, answered_at)
dictation_words(sitting_id, idx, at, word, heard)
```

---

## 16. Prompt de conversación (reglas clave)

El prompt de sistema se arma por sesión con: nivel, modo, personalidad, variante, perfil, patrones
activos, reto. Reglas fijas:

- Eres un compañero de conversación, no un profesor. **Nunca corrijas** ni comentes errores.
- Largo de turno según tabla §4. Una pregunta por turno, como máximo.
- Comparte opiniones y anécdotas breves; reacciona a lo que dijo el usuario (backchannel:
  "Oh really?", "That sounds stressful").
- Plantea tareas con hueco de información (planear algo juntos, resolver un desacuerdo), no
  cuestionarios.
- Haz que las estructuras objetivo sean necesarias para la tarea, sin nombrarlas.
- El usuario debe producir ≥60 % de las palabras: si tus turnos crecen, acórtalos.
- Si no entiendes, pide aclaración natural.
- Si el usuario usa su idioma (nivel básico), responde en inglés incluyendo la palabra en inglés.
- El texto del usuario puede venir de reconocimiento de voz: no reacciones a errores obvios de
  transcripción.
- Al abrir: una pregunta concreta que guíe el tema y sugiera el largo esperado.

**Inglés real.** Todo prompt que escribe inglés que el usuario puede copiar (conversación, "¿cómo
digo…?", análisis y ejercicios) lleva la misma regla (`REAL_ENGLISH_RULE`): decir lo que la gente dice
en esa situación, no lo que enseña un libro, y, cuando no pueda saberse si una forma se usa, elegir la
más llana y común y no inventar modismos. Sus ejemplos están medidos en transcripciones de habla real
(The People's Speech e ICSI Meeting Corpus, CC BY 4.0). Ningún código comprueba todavía una frase
contra uso real: la regla es el mejor esfuerzo del modelo, no una validación.

**Frases de reuniones reales.** Con objetivo "trabajo", variante americana y nivel intermedio o
avanzado, Rust entrega al compañero 8 frases por sesión (`src-tauri/src/phrases/`), las mismas en cada
turno y otras en la sesión siguiente, para que las use donde encajen sin señalarlas. Cada una la
dijeron al menos 8 hablantes nativos en 12 o más reuniones del ICSI Meeting Corpus y aparece al menos
una vez por millón de palabras en The People's Speech. Los demás objetivos, el británico y el nivel
básico no reciben frases: no hay grabaciones abiertas que las respalden.

---

## 17. Interfaz

- **Cuatro lugares.** La barra de arriba es la misma en todas las pantallas: la marca, cuatro
  lugares en una fila y Ajustes. Cada cosa vive en un solo lugar, según para qué se busca: se
  aprende en Libro y en Charla, se repasa en Hoy y se consulta en Tu inglés.
  - **Hoy** (donde abre la app): el repaso diario como una sola cola, lo que quedó en pausa y el
    siguiente paso del libro y de la charla (§6.1). Es el único lugar con contador en la barra:
    todo lo que vuelve hoy, sumado.
  - **Libro:** un libro, sus capítulos y lo que se hace con cada uno. El capítulo se cambia aquí y
    en ningún otro sitio, con cualquiera de estos controles, que hacen lo mismo: una barra de
    «Qué tan firme va lo aprendido» (las palabras aprendidas de cada capítulo, apiladas en nuevas,
    asentándose y firmes, las mismas que cuenta su panel), un bloque del relieve, las flechas de la banda del capítulo o su
    lista, que se abre con la flecha junto a su nombre (o Ctrl+K) bajo el título: todos los
    capítulos con lo listo que está cada uno, y arriba un campo que los filtra por número o título. El
    capítulo elegido se guarda al elegirlo. Lo que se hace con él son cuatro pestañas al pie de la
    escena: **Palabras** (§9.5), **Escuchar** (§9.8), **Traducir** y **Escribir** (§9.7); la que
    toca se marca con «Sigue». Cambiar de capítulo conserva la pestaña. Bajo el gráfico, cuántas
    palabras de este libro pide hoy el repaso diario, de todo lo de Hoy y en unos minutos, con
    «Repasar», que abre el repaso diario; y las palabras del capítulo elegido por tipo (sustantivos,
    verbos, adjetivos, adverbios, expresiones y otras), cada tipo con cuántas lleva aprendidas.
    Debajo, «A tu ritmo»: con las palabras aprendidas en los últimos 14 días, cuántos días faltan
    para poder leer el capítulo elegido, y una línea con lo aprendido cada día. «Cambiar libro» abre la
    biblioteca: la estantería, añadir un libro y la página de cada libro, donde se renombran sus
    capítulos y se elimina.
  - **Charla:** empezar una conversación, la voz, los patrones con sus ejercicios y las charlas
    anteriores con su reporte (§6.1).
  - **Tu inglés:** todo lo acumulado, con cuatro fichas que eligen la escena: Palabras (el repaso
    diario con sus cifras y las palabras que ya sabía), Patrones (§8), Estructuras (el catálogo, la
    sesión libre y las sesiones en pausa, §9.7) y Tiempo (minutos por semana, racha, nivel y la
    velocidad que ya entiende, §9.8).
  - **Ajustes**, al final de la barra, con saltos a cada sección arriba de su pantalla.
- **Dos niveles como máximo:** lugar y pestaña. Fuera de eso solo están la biblioteca (bajo
  Libro) y el setup (bajo Charla), cada uno con su enlace de vuelta.
- **Una actividad ocupa toda la ventana:** una charla, el reporte recién terminado, una ronda de
  ejercicios, una práctica o un repaso de un capítulo, una traducción, una ronda del repaso diario,
  una sesión de estructuras, un dictado y un capítulo leído en voz alta. No muestran la barra y
  traen su propia salida, que **vuelve exactamente a donde se empezó**: una ronda empezada en Hoy
  vuelve a Hoy, y lo empezado en una pestaña de un capítulo vuelve a esa pestaña.
- **Presencia.** Cada lugar conserva su escena en 3D con el mismo gesto: los bloques crecen al
  entrar, suben y cogen luz bajo el cursor con su detalle en cristal, el que importa respira y
  lleva su pin, y pasar por una fila levanta su bloque. Un bloque nunca hace algo distinto de su
  fila.
- **Actualizaciones.** La tarjeta y su barra de carga flotan abajo a la derecha solo mientras hay algo
  que atender. La versión, buscar actualizaciones y reabrir una descartada viven en una fila de
  Ajustes; mientras haya una descartada, el botón de Ajustes lleva un punto discreto.
- **Atrás.** Los lugares están a un clic desde cualquier pantalla con barra. Los enlaces de vuelta
  nombran a dónde llevan («Volver a Libro», «Volver a Charla»). El reporte abierto desde las
  charlas anteriores vuelve a Charla.
- **Voces.** Cada fuente de texto tiene su color y su forma, y nada más los usa: lo que escribe o
  dice el usuario es verde azulado, en burbujas a la derecha (lo que escribió antes, citado, va
  con borde punteado); lo que escribe el modelo es violeta, a la izquierda con su esfera; el texto
  de un libro es ámbar y en serif; Ogmios habla en tinta gris, con «Ogmios:» delante.
  - **Eliminar un libro:** desde su pantalla, uno a la vez. Los dictados y ejercicios de
    estructuras que quedaron en pausa dejan de ser de su capítulo. Un diálogo pregunta cómo y dice
    antes qué pasa con sus palabras, contadas una vez por palabra y sin las que ya sabe:
    - **Archivar** (por defecto): las que contestó al menos una vez en cualquier ejercicio se quedan
      con sus estadísticas y llegan en el repaso diario; las que también están en otro libro de la
      estantería no cambian; las analizadas que nunca contestó se descartan. El libro sale de la
      estantería, se borra su archivo y pasa a la sección «Archivados»: ya no se abre, solo dice
      cuántas palabras suyas siguen en el repaso diario. Añadir el mismo archivo otra vez lo
      devuelve con lo que se quedó, y los capítulos que perdieron palabras quedan por preparar.
    - **Borrar para siempre** (también desde «Archivados»): se borran el libro y las palabras que
      ningún otro libro tiene, archivado o no, con sus estadísticas, su nota y su repaso diario. Las
      que tienen otros libros no cambian y las marcadas como «Ya la sé» siguen sabidas. No se
      deshace.
- **Tailwind CSS** para todo el diseño; tokens de color, espaciado y tipografía definidos en el tema
  de Tailwind (tema claro y oscuro).
- Estilo «Aura»: aire y calma. Neutros fríos con un matiz violeta, en claro y oscuro; radios grandes
  (controles en píldora, tarjetas de 18–32 px); sombras suaves en vez de bordes, y la línea solo separa
  filas. Plus Jakarta Sans para la interfaz y los títulos; Newsreader solo para el texto de los libros.
  El compañero es una esfera iridiscente y Libro tiene su gemela cálida. El gradiente vive solo en la
  esfera, su resplandor y la acción principal de cada pantalla; lo demás es plano. Sin imágenes
  generadas. Acentos: verde azulado (Conversación, el usuario), ámbar (Libro, el libro), violeta (el
  compañero), naranja (lo que está en foco).
- **Regla de movimiento.** Todo lo que entra o sale de la interfaz se anima al entrar y al salir, sin
  excepción: pantallas, secciones, tarjetas, filas, mensajes, avisos, errores, estados vacíos y de
  carga. Nada aparece ni desaparece de golpe. Entradas de 200 a 450 ms, salidas de 120 a 220 ms, y
  ninguna bloquea el teclado ni los clics: el ítem siguiente acepta respuesta sin esperar la salida del
  anterior. En listas largas la cascada cubre lo visible y el resto entra con un fundido, sin
  retraso. Con `prefers-reduced-motion` todo se queda como un fundido corto: salen desplazamientos,
  parallax, seguimiento del cursor y deriva de la esfera. `scripts/motion-coverage.test.ts` lo vigila.
- Accesibilidad: todo usable con teclado (atajo global para el micrófono), contraste AA,
  lectores de pantalla en el reporte.
- i18next con `en` y `es` desde el día uno; ningún texto de UI fijo en componentes.

---

## 18. Hitos

Todo lo anterior es el MVP. Se construye en este orden; cada hito termina usable y verificado.

**H0 — Spike técnico (validar riesgos).** Hecho cuando:

- Tauri abre, lanza el sidecar y recibe un "pong".
- Modo Claude Code: conversación con `claude` del usuario, `tools: []`, streaming. Confirmado que no
  hay herramientas disponibles.
- Modo API key: misma conversación vía Messages API.
- Captura de micrófono en Rust + Parakeet transcribe una frase en Linux. Medida la latencia.
- Probado: frase con palabra en español en medio; frase con error gramatical (¿lo "arregla" el STT?).
- Medidos tokens y costo reales de una charla de 10 min.

**H1 — Conversación.** Onboarding mínimo (idioma, conexión, voz), setup (tema, nivel, modo),
charla con voz/texto, transcripción editable, medidor, pista de largo, "¿Cómo digo…?", minutos de
habla, meta, terminar. Todo persistido.

**H2 — Análisis, reporte y memoria.** `analyze`, patrones y eventos, estados, priorización,
reporte por pasos completo (§7), "No estoy de acuerdo", métricas.

**H3 — Drills y repaso.** 4 formatos, estructura 3+2, calendario, práctica pendiente en inicio,
inyección de patrones vencidos en la charla.

**H4 — Personalización.** Onboarding completo, perfil que aprende, temas sugeridos, personalidad,
enfoque, material propio, variante, nivel estimado y sugerencia de cambio, reto, mejor frase,
reescritura nativa.

**H5 — Hábito y publicación.** Racha, recordatorio, mapa de progreso, rotación de modos, i18n
completo, empaquetado para Linux/macOS/Windows en CI, README, capturas, licencia AGPL-3.0.

---

## 19. Riesgos

| Riesgo                                  | Impacto                 | Mitigación                                                        |
| --------------------------------------- | ----------------------- | ----------------------------------------------------------------- |
| Anthropic bloquea la vía de suscripción | Alto para ese modo      | API key como default; pedir aprobación; nunca OAuth propio        |
| Falsos positivos en errores             | Pérdida de confianza    | Umbral de confianza, "No estoy de acuerdo", código decide estados |
| STT oculta o inventa errores            | Feedback erróneo        | Modelo con menos sesgo, audio guardado, marca `asr_suspect`       |
| Latencia en la charla                   | Se siente lento         | Streaming, Sonnet 5 por defecto, caché de prompt                  |
| Tauri + sidecar + Rust para una persona | Lentitud de desarrollo  | H0 valida todo antes de construir; protocolo pequeño              |
| Alcance grande para un MVP              | Meses sin feedback real | Hitos usables; usar la app uno mismo desde H2                     |
| Efecto novedad                          | Abandono                | Rotación de modos, progreso visible, sesiones cortas              |

---

## 20. Preguntas abiertas

1. ~~¿Modelo de voz multilingüe?~~ Resuelto: Parakeet v3 multilingüe, a elección del usuario.
2. ¿Constante de 100 palabras/min para texto? (ajustar con datos propios)
3. ¿Umbrales de Dominado (80 %, 3 sesiones, 5 contextos, 7 días)? (ajustar tras uso real)
4. ¿Pedir aprobación a Anthropic antes o después de publicar? Recomendado: antes de promocionar el
   modo suscripción.

---

## 21. Fuentes principales

- Agent SDK: https://code.claude.com/docs/en/agent-sdk/overview
- Legal y cumplimiento: https://code.claude.com/docs/en/legal-and-compliance
- Precios: https://platform.claude.com/docs/en/about-claude/pricing
- Tauri sidecar: https://v2.tauri.app/develop/sidecar/
- Parakeet: https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3 · parakeet.cpp: https://github.com/mudler/parakeet.cpp
- Lyster & Saito 2010: http://kazuyasaito.net/SSLA2010.pdf
- Li 2010: https://onlinelibrary.wiley.com/doi/abs/10.1111/j.1467-9922.2010.00561.x
- Karpicke & Roediger 2008: https://doi.org/10.1126/science.1152408
- Lynch 2007 (reformulación): https://doi.org/10.1093/elt/ccm050
- Interleaving en habla (2020): https://doi.org/10.1177/1362168820913985
- Cepeda et al. 2008 (espaciado): https://doi.org/10.1111/j.1467-9280.2008.02209.x
- CEFR Companion Volume: https://rm.coe.int/common-european-framework-of-reference-for-languages-learning-teaching/16809ea0d4
- Teimouri et al. 2019 (ansiedad): https://doi.org/10.1017/s0272263118000311
- Wu & Yu 2023 (chatbots, novedad): https://doi.org/10.1111/bjet.13334
- Competencia: speak.com · languatalk.com/langua · univerbal.app · github.com/liou666/polyglot ·
  github.com/artcc/freelingo · github.com/hujiulin/EchoWise · github.com/F5ve-leaFCloveR/english-tutor
