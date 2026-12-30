// Written by tools/screenshots/make.mjs from the panel's Connect page. Do not edit.
window.CONNECT = [
 {
  "id": "claude-code",
  "name": "Claude Code",
  "kind": "Coding agent",
  "steps": [
   {
    "title": "Open the settings file",
    "text": "It is ~/.claude/settings.json. Create it if it is not there yet.",
    "label": "",
    "paste": "",
    "docs": "https://code.claude.com/docs/en/llm-gateway-connect"
   },
   {
    "title": "Add the gateway",
    "text": "If the file has settings already, add these to them. The address has no /v1 here. Give the last three their own models if you like.",
    "label": "settings.json",
    "paste": "{\n  \"env\": {\n    \"ANTHROPIC_BASE_URL\": \"http://127.0.0.1:8080\",\n    \"ANTHROPIC_AUTH_TOKEN\": \"your-gateway-key\",\n    \"ANTHROPIC_MODEL\": \"fast\",\n    \"ANTHROPIC_DEFAULT_OPUS_MODEL\": \"fast\",\n    \"ANTHROPIC_DEFAULT_SONNET_MODEL\": \"fast\",\n    \"ANTHROPIC_DEFAULT_HAIKU_MODEL\": \"fast\"\n  }\n}",
    "docs": ""
   },
   {
    "title": "Check it",
    "text": "Start claude and type /status. It should show the gateway's address.",
    "label": "",
    "paste": "",
    "docs": ""
   }
  ]
 },
 {
  "id": "opencode",
  "name": "OpenCode",
  "kind": "Coding agent",
  "steps": [
   {
    "title": "Open the settings file",
    "text": "It is ~/.config/opencode/opencode.json. Create it if it is not there yet.",
    "label": "",
    "paste": "",
    "docs": "https://opencode.ai/docs/providers/"
   },
   {
    "title": "Add the gateway as a provider",
    "text": "If the file has settings already, add these to them. Add more models to the list as you need them.",
    "label": "opencode.json",
    "paste": "{\n  \"$schema\": \"https://opencode.ai/config.json\",\n  \"model\": \"blood-gateway/fast\",\n  \"provider\": {\n    \"blood-gateway\": {\n      \"npm\": \"@ai-sdk/openai-compatible\",\n      \"name\": \"Blood gateway\",\n      \"options\": {\n        \"baseURL\": \"http://127.0.0.1:8080/v1\",\n        \"apiKey\": \"your-gateway-key\"\n      },\n      \"models\": {\n        \"fast\": {\n          \"name\": \"fast\"\n        }\n      }\n    }\n  }\n}",
    "docs": ""
   },
   {
    "title": "Check it",
    "text": "Start opencode and type /models. The list should have fast under Blood gateway.",
    "label": "",
    "paste": "",
    "docs": ""
   }
  ]
 },
 {
  "id": "cline",
  "name": "Cline",
  "kind": "Editor extension",
  "steps": [
   {
    "title": "Open the extension's settings",
    "text": "Choose \"OpenAI Compatible\" as the API provider.",
    "label": "",
    "paste": "",
    "docs": ""
   },
   {
    "title": "Fill in the fields",
    "text": "",
    "label": "Settings",
    "paste": "Base URL: http://127.0.0.1:8080/v1\nAPI key:  your-gateway-key\nModel:    fast",
    "docs": "https://docs.cline.bot/provider-config/openai-compatible"
   }
  ]
 },
 {
  "id": "roo-code",
  "name": "Roo Code",
  "kind": "Editor extension",
  "steps": [
   {
    "title": "Open the extension's settings",
    "text": "Choose \"OpenAI Compatible\" as the API provider.",
    "label": "",
    "paste": "",
    "docs": ""
   },
   {
    "title": "Fill in the fields",
    "text": "",
    "label": "Settings",
    "paste": "Base URL: http://127.0.0.1:8080/v1\nAPI key:  your-gateway-key\nModel:    fast",
    "docs": "https://roocodeinc.github.io/Roo-Code/providers/openai-compatible/"
   }
  ]
 },
 {
  "id": "kilo-code",
  "name": "Kilo Code",
  "kind": "Editor extension",
  "steps": [
   {
    "title": "Add a custom provider",
    "text": "In Kilo Code's settings, open Providers and choose \"Custom provider\" at the bottom.",
    "label": "",
    "paste": "",
    "docs": "https://kilo.ai/docs/ai-providers/openai-compatible"
   },
   {
    "title": "Fill in the fields",
    "text": "",
    "label": "Custom provider",
    "paste": "Provider ID:  blood-gateway\nProvider API: OpenAI Compatible\nBase URL:     http://127.0.0.1:8080/v1\nAPI key:      your-gateway-key\nModel:        fast",
    "docs": ""
   }
  ]
 },
 {
  "id": "aider",
  "name": "Aider",
  "kind": "Coding agent",
  "steps": [
   {
    "title": "Set the gateway in your shell",
    "text": "Aider takes the openai/ in front away and sends the rest. It may warn that it does not know the model.",
    "label": "Terminal",
    "paste": "export OPENAI_API_BASE=http://127.0.0.1:8080/v1\nexport OPENAI_API_KEY=your-gateway-key\naider --model openai/fast",
    "docs": "https://aider.chat/docs/llms/openai-compat.html"
   }
  ]
 },
 {
  "id": "codex",
  "name": "Codex CLI",
  "kind": "Coding agent",
  "steps": [
   {
    "title": "Put the key in your shell",
    "text": "Codex reads it from there. Add the line to your shell's profile to keep it.",
    "label": "Terminal",
    "paste": "export BLOOD_GATEWAY_KEY=your-gateway-key",
    "docs": ""
   },
   {
    "title": "Add the gateway to ~/.codex/config.toml",
    "text": "The first two lines go at the top of the file. Codex works with OpenAI's models only, by OpenAI's own names, because it needs the Responses API.",
    "label": "config.toml",
    "paste": "model = \"gpt-5.4\"\nmodel_provider = \"blood-gateway\"\n\n[model_providers.blood-gateway]\nname = \"Blood gateway\"\nbase_url = \"http://127.0.0.1:8080/openai/v1\"\nenv_key = \"BLOOD_GATEWAY_KEY\"\nwire_api = \"responses\"",
    "docs": "https://developers.openai.com/codex/config-advanced"
   },
   {
    "title": "Check it",
    "text": "Start codex and type /status. It should show the gateway as the model provider.",
    "label": "",
    "paste": "",
    "docs": ""
   }
  ]
 },
 {
  "id": "pi",
  "name": "pi",
  "kind": "Coding agent",
  "steps": [
   {
    "title": "Open the models file",
    "text": "It is ~/.pi/agent/models.json. Create it if it is not there yet.",
    "label": "",
    "paste": "",
    "docs": "https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/models.md"
   },
   {
    "title": "Add the gateway as a provider",
    "text": "If the file has providers already, add this one to them. Add more models to the list as you need them.",
    "label": "models.json",
    "paste": "{\n  \"providers\": {\n    \"blood-gateway\": {\n      \"baseUrl\": \"http://127.0.0.1:8080/v1\",\n      \"api\": \"openai-completions\",\n      \"apiKey\": \"your-gateway-key\",\n      \"models\": [\n        {\n          \"id\": \"fast\"\n        }\n      ]\n    }\n  }\n}",
    "docs": ""
   },
   {
    "title": "Start it",
    "text": "",
    "label": "Terminal",
    "paste": "pi --provider blood-gateway --model \"fast\"",
    "docs": ""
   }
  ]
 },
 {
  "id": "oh-my-pi",
  "name": "oh-my-pi",
  "kind": "Coding agent",
  "steps": [
   {
    "title": "Add the gateway to ~/.omp/agent/models.yml",
    "text": "Create the file if it is not there yet. Keep the quotes around the model.",
    "label": "models.yml",
    "paste": "providers:\n  blood-gateway:\n    baseUrl: \"http://127.0.0.1:8080/v1\"\n    api: openai-completions\n    apiKey: \"your-gateway-key\"\n    models:\n      - id: \"fast\"",
    "docs": "https://github.com/can1357/oh-my-pi/blob/main/docs/models.md"
   },
   {
    "title": "Start it",
    "text": "It also asks smaller models for help. Set its smol and slow roles to gateway models to send those here too.",
    "label": "Terminal",
    "paste": "omp --model \"blood-gateway/fast\"",
    "docs": ""
   }
  ]
 },
 {
  "id": "t3-code",
  "name": "T3 Code",
  "kind": "Desktop app",
  "steps": [
   {
    "title": "Open pi's models file",
    "text": "T3 Code runs pi, so install pi first. The file is ~/.pi/agent/models.json. Create it if it is not there yet.",
    "label": "",
    "paste": "",
    "docs": "https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-pi.md"
   },
   {
    "title": "Add the gateway as a provider",
    "text": "If the file has providers already, add this one to them. Add more models to the list as you need them.",
    "label": "models.json",
    "paste": "{\n  \"providers\": {\n    \"blood-gateway\": {\n      \"baseUrl\": \"http://127.0.0.1:8080/v1\",\n      \"api\": \"openai-completions\",\n      \"apiKey\": \"your-gateway-key\",\n      \"models\": [\n        {\n          \"id\": \"fast\"\n        }\n      ]\n    }\n  }\n}",
    "docs": ""
   },
   {
    "title": "Pick it in T3 Code",
    "text": "In Settings, Providers, enable Pi and refresh it. Then start a thread with Pi and choose blood-gateway/fast.",
    "label": "",
    "paste": "",
    "docs": ""
   }
  ]
 },
 {
  "id": "fx",
  "name": "fx",
  "kind": "Coding agent",
  "steps": [
   {
    "title": "Put the key in your shell",
    "text": "fx reads it from there. Add the line to your shell's profile to keep it.",
    "label": "Terminal",
    "paste": "export BLOOD_GATEWAY_KEY=your-gateway-key",
    "docs": ""
   },
   {
    "title": "Add the gateway to ~/.fx/settings.json",
    "text": "If the file has settings already, add these to them. Set context_window to your model's own: fx shortens a long conversation by it.",
    "label": "settings.json",
    "paste": "{\n  \"provider\": \"blood-gateway\",\n  \"providers\": {\n    \"blood-gateway\": {\n      \"protocol\": \"openai-chat-completions\",\n      \"base_url\": \"http://127.0.0.1:8080/v1\",\n      \"auth\": {\n        \"type\": \"bearer\",\n        \"env\": \"BLOOD_GATEWAY_KEY\"\n      },\n      \"model_metadata\": {\n        \"fast\": {\n          \"context_window\": 128000,\n          \"max_output_tokens\": 16000,\n          \"supports_tool_use\": true\n        }\n      }\n    }\n  },\n  \"models\": {\n    \"blood-gateway\": \"fast\"\n  }\n}",
    "docs": "https://fx.sh/docs/configure-fx/custom-model-connections"
   },
   {
    "title": "Check it",
    "text": "",
    "label": "Terminal",
    "paste": "fx doctor config",
    "docs": ""
   }
  ]
 },
 {
  "id": "ai-sdk",
  "name": "Vercel AI SDK",
  "kind": "JavaScript",
  "steps": [
   {
    "title": "Install the packages",
    "text": "",
    "label": "Terminal",
    "paste": "npm install ai @ai-sdk/openai-compatible",
    "docs": ""
   },
   {
    "title": "Use the gateway as a provider",
    "text": "Take this package and not @ai-sdk/openai, which calls the Responses API unless told otherwise.",
    "label": "JavaScript",
    "paste": "import { createOpenAICompatible } from \"@ai-sdk/openai-compatible\";\nimport { streamText } from \"ai\";\n\nconst gateway = createOpenAICompatible({\n  name: \"blood-gateway\",\n  baseURL: \"http://127.0.0.1:8080/v1\",\n  apiKey: \"your-gateway-key\",\n  includeUsage: true,\n});\nconst { textStream } = streamText({ model: gateway(\"fast\"), prompt: \"Say hi\" });\nfor await (const text of textStream) process.stdout.write(text);",
    "docs": "https://ai-sdk.dev/providers/openai-compatible-providers"
   }
  ]
 },
 {
  "id": "openai-sdk",
  "name": "OpenAI library",
  "kind": "Python, JavaScript",
  "steps": [
   {
    "title": "In Python",
    "text": "",
    "label": "Python",
    "paste": "from openai import OpenAI\n\nclient = OpenAI(base_url=\"http://127.0.0.1:8080/v1\", api_key=\"your-gateway-key\")\nreply = client.chat.completions.create(\n    model=\"fast\",\n    messages=[{\"role\": \"user\", \"content\": \"Say hi\"}],\n)\nprint(reply.choices[0].message.content)",
    "docs": ""
   },
   {
    "title": "In JavaScript",
    "text": "",
    "label": "JavaScript",
    "paste": "import OpenAI from \"openai\";\n\nconst client = new OpenAI({ baseURL: \"http://127.0.0.1:8080/v1\", apiKey: \"your-gateway-key\" });\nconst reply = await client.chat.completions.create({\n  model: \"fast\",\n  messages: [{ role: \"user\", content: \"Say hi\" }],\n});\nconsole.log(reply.choices[0].message.content);",
    "docs": ""
   },
   {
    "title": "Or without changing code",
    "text": "The library reads these by itself.",
    "label": "Terminal",
    "paste": "export OPENAI_BASE_URL=http://127.0.0.1:8080/v1\nexport OPENAI_API_KEY=your-gateway-key",
    "docs": ""
   }
  ]
 },
 {
  "id": "anthropic-sdk",
  "name": "Anthropic library",
  "kind": "Python, JavaScript",
  "steps": [
   {
    "title": "In Python",
    "text": "The address has no /v1: the library adds it.",
    "label": "Python",
    "paste": "from anthropic import Anthropic\n\nclient = Anthropic(base_url=\"http://127.0.0.1:8080\", api_key=\"your-gateway-key\")\nreply = client.messages.create(\n    model=\"fast\",\n    max_tokens=1024,\n    messages=[{\"role\": \"user\", \"content\": \"Say hi\"}],\n)\nprint(reply.content[0].text)",
    "docs": ""
   },
   {
    "title": "Or without changing code",
    "text": "The library reads these by itself.",
    "label": "Terminal",
    "paste": "export ANTHROPIC_BASE_URL=http://127.0.0.1:8080\nexport ANTHROPIC_API_KEY=your-gateway-key",
    "docs": ""
   }
  ]
 },
 {
  "id": "other",
  "name": "Anything else",
  "kind": "Address, key, model",
  "steps": [
   {
    "title": "Use it like OpenAI",
    "text": "Most apps ask for an address, a key and a model. The list of models is at /v1/models.",
    "label": "OpenAI-compatible",
    "paste": "Base URL: http://127.0.0.1:8080/v1\nAPI key:  your-gateway-key\nModel:    fast",
    "docs": ""
   },
   {
    "title": "Try it in a terminal",
    "text": "",
    "label": "Terminal",
    "paste": "curl http://127.0.0.1:8080/v1/chat/completions \\\n  -H \"Authorization: Bearer your-gateway-key\" \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\": \"fast\", \"messages\": [{\"role\": \"user\", \"content\": \"Say hi\"}]}'",
    "docs": ""
   },
   {
    "title": "See who is calling",
    "text": "Send the header X-App-Name with a name, and the log shows it next to the key.",
    "label": "",
    "paste": "",
    "docs": ""
   }
  ]
 }
];
