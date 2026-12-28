import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

import { trackKeyboard } from './lib/viewport';

trackKeyboard();
export default mount(App, { target: document.getElementById('app')! });
