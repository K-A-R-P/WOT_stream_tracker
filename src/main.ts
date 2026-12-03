import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import './theme.css';
import './views.css';
import './milestone-bar.css';
import './tooltip.css';
import './fx.css';

const app = mount(App, { target: document.getElementById('app')! });

export default app;
