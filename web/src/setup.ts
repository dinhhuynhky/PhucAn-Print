import { mount } from 'svelte';
import './app.css';
import Setup from './Setup.svelte';
import { followTheme } from './lib/theme';
import { trackKeyboard } from './lib/viewport';

followTheme();
trackKeyboard();
export default mount(Setup, { target: document.getElementById('app')! });
