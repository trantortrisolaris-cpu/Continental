# Continental

Juego de cartas **Continental** (tríos y escaleras) para Android y navegador.

- **Contra la máquina**: de 1 a 7 rivales controlados por la máquina.
- **Varios jugadores en un dispositivo**: de 2 a 8 personas y máquinas. El móvil se pasa de mano en mano y las cartas se ocultan entre turnos.
- **Online**: un jugador crea una sala y comparte el código de 5 letras. Los demás se unen desde su móvil. Se pueden rellenar asientos con máquinas. Si alguien se desconecta, la máquina juega por él hasta que vuelva a entrar con el mismo código.

## Reglas implementadas

Basadas en <https://www.nhfournier.es/como-jugar/continental/>:

| Ronda | Cartas | Contrato |
|------:|------:|----------|
| 1 | 6 | 2 tríos |
| 2 | 7 | 1 trío y 1 escalera |
| 3 | 8 | 2 escaleras |
| 4 | 9 | 3 tríos |
| 5 | 10 | 2 tríos y 1 escalera |
| 6 | 11 | 1 trío y 2 escaleras |
| 7 | 12 | 3 escaleras |

- Barajas de 52 cartas más 2 comodines cada una: 2 barajas hasta 4 jugadores, 3 barajas para 5 o 6 jugadores y 4 barajas para 7 u 8.
- **Trío**: 3 o más cartas del mismo valor. Lleva al menos una carta natural y como mucho 2 comodines.
- **Escalera**: 4 o más cartas seguidas del mismo palo, sin repetir y con al menos 2 cartas naturales. El as puede ir antes del 2, después del rey o entre ambos.
- **Turno**: robas del mazo o coges el descarte. Después puedes bajarte (exactamente el contrato) y, una vez bajado, añadir cartas a cualquier combinación o sustituir comodines de escaleras (el comodín pasa a tu mano). Terminas descartando. No se puede descartar la carta que acabas de coger del descarte.
- **Comprar**: si el jugador de turno roba del mazo, otro jugador que no esté bajado puede quedarse el descarte. Al hacerlo se lleva también una carta del montón de castigo. El límite de compras por ronda se puede configurar.
- **Cierre**: la ronda acaba cuando alguien se queda sin cartas. Los demás suman los puntos de su mano: comodín 50, as 20, de la K al 8 10, y del 7 al 2 5. Gana quien tenga menos puntos tras las 7 rondas.

La página de reglas deja algunos detalles abiertos. Este juego los resuelve así: las escaleras necesitan 2 cartas naturales, hay que bajar exactamente el contrato, se puede cerrar sin descartar y no se puede descartar la carta recién cogida del descarte.

## Estructura

```
www/                 Aplicación web (HTML/CSS/JS sin bundler)
  js/rules.js        Cartas, contratos, validación de combinaciones y búsqueda del contrato
  js/engine.js       Motor del juego (estado JSON + acciones validadas)
  js/ai.js           Jugador automático
  js/session.js      Sesión anfitrión (motor, máquinas, red) y sesión cliente
  js/net.js          Red P2P con WebRTC (PeerJS)
  js/graphics.js     Cartas, reversos, iconos y avatares en SVG
  js/app.js          Interfaz
tests/               Tests (node --test), incluidas partidas completas entre máquinas
scripts/             build (copia PeerJS y las tipografías a www/) y servidor local
.github/workflows/   Compilación del APK con GitHub Actions
```

## Desarrollo

```bash
npm install
npm test
npm run serve        # http://localhost:8080
```

## APK con GitHub Actions

El workflow `.github/workflows/android.yml` se ejecuta en cada push a `main`/`master`, en cada pull request y a mano desde la pestaña *Actions*. Hace lo siguiente:

1. Ejecuta los tests.
2. Genera el proyecto Android con Capacitor (`npx cap add android`).
3. Compila `continental-debug.apk` y lo sube como artefacto (`continental-apk`).
4. Si el push es de una etiqueta `v*` (p. ej. `git tag v1.0.0 && git push --tags`), publica el APK en una *Release*.

El APK de debug se puede instalar directamente en el móvil (activa «Instalar apps desconocidas»).

### APK firmado (opcional)

Añade estos secretos en *Settings → Secrets and variables → Actions* para que se genere también `continental-release.apk` firmado:

| Secreto | Contenido |
|---|---|
| `KEYSTORE_BASE64` | `base64 -w0 mi.keystore` |
| `KEYSTORE_PASSWORD` | contraseña del keystore |
| `KEY_ALIAS` | alias de la clave |
| `KEY_PASSWORD` | contraseña de la clave |

Para crear un keystore: `keytool -genkey -v -keystore mi.keystore -alias continental -keyalg RSA -keysize 2048 -validity 10000`

### Compilar en local

Necesitas JDK 21 y el SDK de Android:

```bash
npm install
npx cap add android   # solo la primera vez
npm run android:apk   # android/app/build/outputs/apk/debug/app-debug.apk
```

## Gráficos

Las cartas se dibujan en SVG con diseño propio: palos vectoriales, figuras J/Q/K, comodín y reverso. No hay imágenes externas. Las tipografías [Playfair Display](https://fonts.google.com/specimen/Playfair+Display) e [Inter](https://rsms.me/inter/) (licencia SIL OFL) van incluidas en la app a través de `@fontsource`, así que funcionan sin conexión.

## Modo online

Se usa WebRTC a través de [PeerJS](https://peerjs.com/) con su servidor público de señalización. No hace falta servidor propio, pero los dispositivos necesitan Internet. El móvil que crea la sala ejecuta la partida: si sale, la sala se cierra.
