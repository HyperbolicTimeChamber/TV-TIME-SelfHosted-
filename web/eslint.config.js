import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";

// Same rules as app/eslint.config.js, plus Vite's fast refresh check
export default tseslint.config(
	js.configs.recommended,
	...tseslint.configs.recommended,
	{
		plugins: { "react-hooks": reactHooks, "react-refresh": reactRefresh },
		rules: {
			...reactHooks.configs.recommended.rules,
			// Not using React Compiler — disable all compiler-specific rules
			"react-hooks/refs": "off",
			"react-hooks/set-state-in-effect": "off",
			"react-hooks/immutability": "off",
			"react-hooks/preserve-manual-memoization": "off",
			"react-hooks/static-components": "off",
			"react-hooks/purity": "off",
			"react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
			// Allow unused vars prefixed with _
			"@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
			"@typescript-eslint/no-explicit-any": "off",
			"no-empty": ["error", { allowEmptyCatch: true }],
			"@typescript-eslint/no-empty-function": "off",
			"no-console": ["warn", { allow: ["warn", "error"] }],
		},
	},
	{ files: ["tests/**"], rules: { "react-refresh/only-export-components": "off" } },
	{ ignores: ["node_modules/", "dist/"] },
);
