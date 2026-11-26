import views from './views';
import add from './add';

const calendar = { en: { ...views.en, ...add.en }, nl: { ...views.nl, ...add.nl } };
export default calendar;
