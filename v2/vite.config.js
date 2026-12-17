import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// index.html (owned by UI agent) must contain <div id="root"></div>
// and <script type="module" src="/src/main.jsx"></script>
export default defineConfig({
  plugins: [react()],
});
