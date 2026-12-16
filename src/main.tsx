import { render } from 'preact';
import '@phosphor-icons/web/regular';
import '@phosphor-icons/web/bold';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './ui/theme.css';
import { App } from './ui/App';
import { watchConnection } from './state/offline';
import { startUsageCount } from './state/usage';

watchConnection();
startUsageCount();
const root = document.getElementById('app')!;
root.replaceChildren(); // index.html's text for crawlers
render(<App />, root);
