/* Sugar & Salt new menu, from the Costing tab of "Sugar & Salt – Profit Plan" (read 9 Dec 2026, revision 268).
   Prices in pence. Item contents from the Recipes tab. Anything marked ask:true is NOT in the sheet. */
window.MENU = {
  breakfast: {
    rolls: [
      {n:'The Classic', d:'Bacon roll, two rashers', p:245},
      {n:'Fried Egg Roll', p:245},
      {n:'Tattie Scone Roll', p:275},
      {n:'Bacon & Egg Roll', p:295},
      {n:'BLT', d:'Bacon, lettuce, tomato', p:345},
      {n:'Link Sausage Roll', p:350},
      {n:'Lorne Sausage Roll', p:350},
      {n:'Black Pudding Roll', p:350},
      {n:'Polony Roll', p:350},
      {n:'The Big Scot', d:'Lorne, black pudding, egg, tattie scone', p:445},
      {n:'The Ultimate Roll', d:'Bacon, egg, sausage, polony, hash brown', p:495},
      {n:'Breakfast Wrap', d:'Two bacon, sausage, egg, hash brown, cheese', p:495},
    ],
    boxes: [
      {n:'The Full Dundee', d:'3 bacon, 2 sausages, black pudding, polony, 2 eggs, 2 hash browns, tattie scone, beans, mushrooms, tomato, roll', p:1195},
      {n:'The Big Breakfast', d:'2 bacon, sausage, egg, hash brown, beans, tomato, roll', p:595},
      {n:'The Wee Breakfast', d:'Bacon, sausage, egg, beans, roll', p:445},
    ],
    extras: [
      {n:'Make it a baguette', p:100, plus:true},
      {n:'Egg, hash brown, beans or cheese', p:95, plus:true},
      {n:'Sausage, Lorne, black pudding or polony', p:125, plus:true},
    ],
    deals: [
      {n:'Roll & a Brew', d:'Any 2.45 roll and a tea', p:350},
      {n:'Roll & a Coffee', d:'Any 2.45 roll and a coffee', p:425},
      {n:'Crew Deal', d:'Four Classics and four teas', p:1200},
    ],
  },
  chips: [
    {n:'Chips', p:345},
    {n:'Large Chips', p:495},
    {n:'Peri Peri Chips', p:395},
    {n:'Chip Roll', p:345},
  ],
  toppings: {names:'Cheese, curry sauce, beans, coleslaw or gravy', p:100},
  loaded: [
    {n:'Salty Chips', d:'Peri peri chicken, cheese, jalapeños, chipotle', p:595, hero:true},
    {n:'Macaroni & Chips', p:695},
    {n:'Chicken Curry & Chips', p:695},
    {n:'Mince, Gravy & Chips', p:745},
    {n:'Steak, Gravy & Chips', p:745},
  ],
  burgers: [
    {n:'Single Burger', d:'4oz quarter-pounder', p:395},
    {n:'Double Burger', d:'Two 4oz patties', p:545},
    {n:'Bacon Cheeseburger', d:'Patty, two bacon, cheese', p:545},
    {n:'Hash Brown Burger', d:'Patty, hash brown, cheese', p:525},
  ],
  burgerExtras: [
    {n:'Make it a meal', d:'Chips and a can', p:250, plus:true},
    {n:'Make it a cheeseburger', p:100, plus:true},
  ],
  dip: {n:'Dip pot', p:75},
  student: {n:'Student Deal', d:'Chips and a can', p:395},
  byo: {
    bases: [
      {n:'Fresh Roll', p:395},
      {n:'Baguette', p:445},
      {n:'Wrap', p:495},
      {n:'Panini', p:495},
      {n:'Chips', p:595},
    ],
    fillings: ['Peri Peri Chicken','Coronation Chicken','Chicken Tikka','Cajun Chicken','Chicken & Bacon Mayo','Tuna Mayo','Egg Mayo'],
    salad: ['Lettuce','Tomatoes','Red Onions','Cucumber','Peppers','Sweetcorn','Jalapeños'],
    sauces: ['Mayo','Garlic Mayo','Ketchup','Brown','BBQ','Sweet Chilli','Chipotle','Spicy Ranch'],
    extras: [
      {n:'Extra filling', p:150, plus:true},
      {n:'Add cheese', p:100, plus:true},
    ],
  },
  grab: [
    {n:'Peri Peri Chicken Wrap', p:345},
    {n:'Chicken & Bacon Mayo Wrap', p:345},
    {n:'Coronation Chicken Roll', p:345},
    {n:'Tuna Mayo Roll', p:325},
    {n:'Egg Mayo Roll', p:295},
  ],
  pies: {p:295, names:['Doner & Chilli','Mac ’n’ Cheese','Chicken Curry','Steak & Gravy','Mince & Gravy','Mince & Beans','Pepperoni & Cheese']},
  deli: [
    {n:'Salad Box', d:'Any filling, full salad, sauce', p:495},
    {n:'Baked Potato', d:'Cheese & beans', p:495},
    {n:'Baked Potato', d:'With any filling', p:545},
  ],
  potatoExtra: {n:'Extra cheese', p:100, plus:true},
  drinks: [
    {n:'Tea', p:145},
    {n:'Coffee', d:'Latte', p:245},
    {n:'Hot Chocolate', p:245},
    {n:'Can', p:145},
  ],
};
window.fmt = function (p, plus) { return (plus ? '+' : '') + (p / 100).toFixed(2); };
