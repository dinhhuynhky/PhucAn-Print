import { mount } from 'svelte';
import './app.css';
import Setup from './Setup.svelte';

import { trackKeyboard } from './lib/viewport';

trackKeyboard();
export default mount(Setup, { target: document.getElementById('app')! });
