import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { followTheme } from './lib/theme';
import { trackKeyboard } from './lib/viewport';

followTheme();
trackKeyboard();
export default mount(App, { target: document.getElementById('app')! });
