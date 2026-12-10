-- Справочник видов деятельности (в задании — «категории»).
--
-- Список общий для всех пользователей и меняется только миграциями: интерфейса
-- создания и редактирования нет. `ON CONFLICT (code) DO NOTHING` делает
-- повторный запуск безопасным и не создаёт дублей.
INSERT INTO activities (code, title_ru, title_en, title_de, sort_order) VALUES
  ('programming', 'Программирование', 'Programming', 'Programmierung', 10),
  ('testing', 'Тестирование', 'Testing', 'Testen', 20),
  ('docs_reading', 'Чтение документации', 'Reading documentation', 'Dokumentation lesen', 30),
  ('task_formulation', 'Формулировка задачи', 'Task formulation', 'Aufgabenformulierung', 40),
  ('architecture_planning', 'Планирование архитектуры', 'Architecture planning', 'Architekturplanung', 50),
  ('code_review', 'Код-ревью', 'Code review', 'Code-Review', 60),
  ('debugging', 'Отладка', 'Debugging', 'Fehlersuche', 70),
  ('design', 'Дизайн', 'Design', 'Design', 80)
ON CONFLICT (code) DO NOTHING;
