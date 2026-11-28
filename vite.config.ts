import { fileURLToPath } from 'node:url';
import {globSync} from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({ plugins:[react(),tailwindcss()], resolve:{alias:{"@":fileURLToPath(new URL("./src",import.meta.url))}}, clearScreen:false, server:{port:4173, strictPort:true, proxy:{'/api':{target:'http://127.0.0.1:4318',changeOrigin:false}}}, preview:{port:4175, strictPort:true}, build:{target:'es2022',rollupOptions:{input:['index.html',...globSync('landing/**/index.html')]}} });
