// Bir navbatga bir nechta xizmat: nomlari "Plomba + Tish tozalash" ko'rinishida yoziladi. Server ham, sahifa ham shu qoidani ishlatadi.
export const SEP = ' + ';

// Tanlanganlardan bitta umumiy xizmat: vaqt qo'shiladi; narx faqat hammasining narxi yozilgan bo'lsa chiqadi.
// Ro'yxatda yo'q nom bo'lsa yoki hech narsa tanlanmasa null.
export function combine(list, value) {
  const text = String(value ?? '');
  const exact = list.find((s) => s.name === text);
  if (exact) return exact;
  const names = new Set(text.split(SEP));
  const picked = list.filter((s) => names.has(s.name));
  if (picked.length !== names.size) return null;
  return {
    name: picked.map((s) => s.name).join(SEP),
    minutes: picked.reduce((sum, s) => sum + s.minutes, 0),
    price: picked.every((s) => s.price) ? picked.reduce((sum, s) => sum + s.price, 0) : 0,
  };
}
