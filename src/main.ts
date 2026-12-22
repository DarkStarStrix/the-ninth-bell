import '@fontsource/grenze-gotisch/500.css'; import '@fontsource/alegreya/400.css'; import '@fontsource/alegreya/400-italic.css'; import '@fontsource/alegreya/700.css'; import '@fontsource/alegreya-sans-sc/500.css';
import './ui/style.css';
import { Game } from './core/Game';
import { ITEMS } from './data/items';
const game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui')!);
game.start().catch(e => { console.error(e); document.getElementById('ui')!.innerHTML = '<div class="screen veil center"><h1>The bell will not ring</h1><p>The game could not start. It needs a browser with WebGL 2, such as a current Chrome, Edge, Firefox or Safari, with hardware acceleration turned on.</p></div>'; });
// The automated playtest reads state through this handle.
if (import.meta.env.DEV || new URLSearchParams(location.search).has('dev')) Object.assign(window, { game, __items: ITEMS });
