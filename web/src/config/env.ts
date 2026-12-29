const apiUrl: string | undefined = import.meta.env.VITE_API_URL

// Sem endereço padrão: com um, o front desta cópia falaria com a API de outra sem avisar.
if (!apiUrl) {
  throw new Error('VITE_API_URL não definida. Suba o ambiente com "npm run up" na raiz do projeto.')
}

export const API_URL = apiUrl
