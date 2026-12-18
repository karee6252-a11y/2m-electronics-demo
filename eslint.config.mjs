import next from "eslint-config-next";

const config = [
  {
    ignores: ["node_modules/**", ".next/**", "print-agent/**", "public/**", "scripts/**"],
  },
  ...next,
  {
    rules: {
      // قواعد إرشادية خاصة بمترجم React: تهيئة النماذج عند فتح النوافذ نمط مقصود هنا
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
    },
  },
];

export default config;
