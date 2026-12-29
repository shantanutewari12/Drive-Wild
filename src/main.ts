import './styles/game.css';
import { Game } from './core/Game';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ui = document.querySelector<HTMLDivElement>('#ui')!;
const game = new Game(canvas, ui);
void game.boot();
