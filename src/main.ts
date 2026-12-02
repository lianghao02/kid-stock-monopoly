import './ui/styles/tokens.css';
import './ui/styles/layout.css';
import './ui/styles/newsroom.css';
import './ui/styles/animations.css';
import { AppController } from './ui/appController.ts';

function bootstrap(): void {
  const root = document.getElementById('app');
  if (!root) {
    throw new Error('找不到根掛載節點 #app');
  }
  new AppController(root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
