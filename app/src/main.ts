import '@jungherz-de/glasskit/glasskit.css'
import './app.css'
import { mount } from 'svelte'
import App from './App.svelte'
import { startLanguage } from './lib/i18n.ts'

await startLanguage()
mount(App, { target: document.getElementById('app')! })
