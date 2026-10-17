import prettier from 'eslint-config-prettier';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

export default ts.config(
	js.configs.recommended,
	...ts.configs.recommendedTypeChecked,
	...svelte.configs['flat/recommended'],
	prettier,
	...svelte.configs['flat/prettier'],
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node },
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname
			}
		}
	},
	{
		files: ['**/*.svelte'],
		languageOptions: {
			parserOptions: {
				parser: ts.parser,
				extraFileExtensions: ['.svelte']
			}
		}
	},
	{
		files: [
			'eslint.config.js',
			'svelte.config.js',
			'vitest.config.ts',
			'playwright.config.ts',
			'playwright.fixtools.config.ts',
			'playwright.config.wp11.ts',
			'playwright.config.wp09.ts',
			'playwright.config.wp14.ts',
			'playwright.config.wp15.ts',
			'scripts/**/*.ts',
			'tests/**/*.ts'
		],
		extends: [ts.configs.disableTypeChecked]
	},
	{
		ignores: ['build/', '.svelte-kit/', 'dist/', 'eval/', 'static/', 'spike/']
	}
);
