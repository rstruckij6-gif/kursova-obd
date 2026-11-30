export const manageLinks = [
  { view: "overview", label: "Огляд", admin: false, group: "Публікації", icon: "M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 4v3h6V4z" },
  { view: "articles", label: "Статті", admin: false, group: "Публікації", icon: "M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3" },
  { view: "calendar", label: "Календар", admin: false, group: "Публікації", icon: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" },
  { view: "moderation", label: "Модерація", admin: true, group: "Спільнота", icon: "M4 5h16v11H9l-5 4z" },
  { view: "users", label: "Користувачі", admin: true, group: "Спільнота", icon: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 7M18 15a7 7 0 0 1 4 6" },
  { view: "taxonomy", label: "Довідники", admin: true, group: "Дані", icon: "M3 12V4h8l10 9-8 8zM7.5 8.5h.01" },
  { view: "analytics", label: "Аналітика", admin: true, group: "Дані", icon: "M4 20V4M4 20h16M8 16v-4M13 16V7M18 16v-6" },
  { view: "audit", label: "Журнал дій", admin: true, group: "Дані", icon: "M12 7v5l3 2M4 12a8 8 0 1 0 3-6M4 4v4h4" },
  { view: "labs", label: "SQL-запити", admin: true, group: "Дані", icon: "m5 8 4 4-4 4M12 17h7" },
];
