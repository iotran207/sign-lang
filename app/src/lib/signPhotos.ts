// Ảnh chụp bàn tay thật ra chữ cái ASL, từ một bộ ảnh Pexels (https://www.pexels.com/photo/9017429/ và các ảnh cùng bộ,
// giấy phép Pexels), đã cắt. E, J, K, M, Z không có ảnh chắc chắn đúng nên chỉ hiện chữ (J và Z vốn có chuyển động).
export const PHOTO_LETTERS = "ABCDFGHILNOPQRSTUVWXY";

export const signPhoto = (letter: string): string | null => (letter && PHOTO_LETTERS.includes(letter) ? `./signs/${letter.toLowerCase()}.jpg` : null);
