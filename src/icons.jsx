import { Carrot, Shirt, Fuel, Coffee, Umbrella, Car, House, Pill, Bus, Briefcase, Laptop, Gift, Star, Dumbbell, Hospital, Utensils, Wine, BookOpen, Coins, ShoppingCart, CreditCard, Wallet, Tag,
  Send, Smartphone, ArrowDownToLine, Repeat, ReceiptText, Landmark, Package, Banknote, ShoppingBag, Plane, Baby, PawPrint, Gamepad2, Music, Film, Wifi, Zap, Droplet, GraduationCap, Heart, Scissors, Wrench, PiggyBank } from 'lucide-react'

// Category icons are stored as emoji keys in data.json; the UI always draws the Lucide icon.
const MAP = { '🥦': Carrot, '👖': Shirt, '⛽': Fuel, '☕': Coffee, '🏖': Umbrella, '🚗': Car, '🏠': House, '💊': Pill, '🚌': Bus, '💼': Briefcase,
  '🧑‍💻': Laptop, '🎁': Gift, '⭐': Star, '🏋': Dumbbell, '🏥': Hospital, '🍴': Utensils, '🍷': Wine, '📚': BookOpen, '💰': Coins, '🛒': ShoppingCart, '💳': CreditCard,
  '👛': Wallet, '💸': Send, '📱': Smartphone, '📥': ArrowDownToLine, '🔁': Repeat, '🧾': ReceiptText, '🏦': Landmark, '📦': Package, '💵': Banknote, '🛍': ShoppingBag,
  '✈': Plane, '👶': Baby, '🐾': PawPrint, '🎮': Gamepad2, '🎵': Music, '🎬': Film, '📶': Wifi, '⚡': Zap, '💧': Droplet, '🎓': GraduationCap, '❤': Heart, '✂': Scissors, '🔧': Wrench, '🐷': PiggyBank }

// Choices for the "new category" picker: key → Russian label.
const NAMES = { '🛒': 'Покупки', '🥦': 'Продукты', '🍴': 'Еда', '🍷': 'Бар', '☕': 'Кафе', '🚗': 'Машина', '⛽': 'Топливо', '🚌': 'Транспорт', '🏠': 'Дом', '⚡': 'Коммуналка', '📱': 'Связь',
  '📶': 'Интернет', '💊': 'Аптека', '🏥': 'Здоровье', '🏋': 'Спорт', '👖': 'Одежда', '🛍': 'Шопинг', '🎁': 'Подарки', '✈': 'Путешествия', '🏖': 'Отдых', '🎬': 'Кино',
  '🎮': 'Игры', '🎵': 'Музыка', '📚': 'Книги', '🎓': 'Учёба', '👶': 'Дети', '🐾': 'Питомцы', '✂': 'Красота', '🔧': 'Ремонт', '🔁': 'Подписки', '🧾': 'Налоги',
  '💸': 'Переводы', '📥': 'Входящие', '💼': 'Зарплата', '🧑‍💻': 'Фриланс', '🏦': 'Банк', '💵': 'Наличные', '💰': 'Деньги', '🐷': 'Накопления', '❤': 'Благотворительность', '📦': 'Прочее' }
export const ICONS = Object.keys(NAMES)
export const ICON_LABELS = NAMES

export default function Ico({ icon, size = 22 }) {
  const I = MAP[(icon || '').replace(/️/g, '')] || Tag
  return <I size={size} strokeWidth={1.75} />
}
