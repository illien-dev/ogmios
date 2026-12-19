# Repaso diario: «Ambas» pregunta los dos lados en la misma ronda

## Por qué

En una ronda de «Ambas» cada palabra sale una sola vez; el otro lado llega días después, cuando
vuelve a tocar. Quien acierta inglés → español no demuestra que sabe español → inglés, que es lo
que más cuesta y lo que más importa. El usuario elige «Ambas» y espera los dos lados.

## Qué cambia

- En una ronda de «Ambas», cada palabra de un libro se pregunta dos veces: una por cada lado.
- Primero todas por un lado; después las mismas por el otro, en otro orden. El segundo lado nunca
  sale justo después del primero mientras quede otra palabra por preguntar.
- La palabra cuenta una vez: sube un escalón solo con los dos lados acertados. Un fallo en
  cualquiera la baja un escalón y vuelve a los días de ese escalón, mañana si cae al primero;
  suma un solo fallo aunque falle los dos.
- Tras fallar el primer lado, el segundo se pregunta igual, como refuerzo, y no cuenta.
- 10 palabras son hasta 20 preguntas: la barra y los minutos ofrecidos cuentan preguntas.
- El resumen cuenta palabras.

## Qué no cambia

- Las rondas de un solo sentido.
- Las palabras pedidas en una charla: solo hacia el inglés, una vez.
- El calendario (1 → 3 → 7 → 21 → 60), las categorías por esfuerzo y los tamaños 10, 20 y 40.
- El historial guardado: ninguna palabra cambia de escalón ni de fecha con la actualización.
- Una palabra entendida solo con su frase sigue pendiente y la ronda no la vuelve a preguntar.

## Sería un fracaso aunque funcione

- Que dos aciertos en un día suban dos escalones.
- Que salir a media ronda suba una palabra con un solo lado acertado.
- Que una palabra fallada cuente dos fallos y pase antes a Rebeldes.

## Enfoques

1. **Cada respuesta es una fila de `word_events`, con una marca de si cuenta (elegido).** Una
   columna nueva `counts`. El primer lado acertado se guarda sin contar; el segundo decide. El
   primer lado fallado cuenta ya; su segundo lado se guarda sin contar. Las filas de antes
   cuentan todas, como hasta ahora. «Frase mala» sigue retirando la última respuesta por su id.
2. **Tabla aparte para el primer lado.** `word_events` queda con una fila por palabra y ronda,
   pero la respuesta del primer lado pierde su id y «Frase mala» necesita dos caminos.
3. **Contar cada lado por separado.** Descartado: dos aciertos suben dos escalones.

## Cómo

- `memory/recall.rs` decide, sin base de datos: el otro lado, y si una respuesta cuenta según lo
  que pasó con el primer lado.
- `db/recall.rs`: el escalón, los fallos y el resumen leen solo las filas que cuentan; lo
  preguntado en la ronda se lee de todas.
- `commands/recall.rs`: la ronda tiene dos pasadas. La primera, como hoy, sin repetir palabra. La
  segunda pregunta el lado que falta de cada palabra de libro de la primera, aunque ya no esté
  pendiente.
- Minutos: en «Ambas», una pregunta por palabra de charla y dos por palabra de libro, también en
  Hoy y en el panel del libro, que ofrecen «Ambas» por defecto.
- `ipcMockRecall.ts` hace lo mismo. `docs/SPEC.md` §9.4 lo dice.

## Datos de antes

Migración: `word_events.counts`, 1 en todas las filas existentes. Test que parte de filas
viejas: la palabra queda en el mismo escalón y con la misma fecha. Se ve al instante, sin
ninguna pasada en segundo plano.
