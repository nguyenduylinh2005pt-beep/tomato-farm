import grade1Img from '@/assets/grade-1.svg'
import grade2Img from '@/assets/grade-2.svg'
import grade3Img from '@/assets/grade-3.svg'
import fallbackImg from '@/assets/grade-fallback.svg'

export interface ProductMeta {
  grade: string
  displayName: string
  shortTag: string
  description: string
  highlights: string[]
  imageSrc: string
}

export const PRODUCTS_CONFIG: Record<string, ProductMeta> = {
  Grade_1: {
    grade: 'Grade_1',
    displayName: 'Cà chua chín (Loại 1)',
    shortTag: 'Tuyển chọn từ băng chuyền · Servo 1',
    description:
      'Cà chua chín đỏ tự nhiên, vỏ căng bóng, thịt quả dày và ngọt thanh. Được phân loại tự động từ băng chuyền, phù hợp ăn tươi, làm salad hoặc đóng hộp.',
    highlights: [
      'Phân loại tự động bằng AI theo độ chín',
      'Thu hoạch và đóng gói trong ngày tại vườn',
      'Không chất bảo quản, cân đo minh bạch',
    ],
    imageSrc: grade1Img,
  },
  Grade_2: {
    grade: 'Grade_2',
    displayName: 'Cà chua xanh (Loại 2)',
    shortTag: 'Tươi giòn, bảo quản lâu · Servo 2',
    description:
      'Cà chua xanh/chớm chín, độ cứng cao, giữ tươi lâu khi vận chuyển xa hoặc để chín dần tự nhiên. Phù hợp nấu canh chua, xào hoặc nhập sỉ.',
    highlights: [
      'Bảo quản lâu, ít dập nát khi giao xa',
      'Thích hợp nấu ăn hằng ngày hoặc trữ kho',
      'Giá hợp lý cho đơn gia đình & bếp ăn',
    ],
    imageSrc: grade2Img,
  },
  Grade_3: {
    grade: 'Grade_3',
    displayName: 'Cà chua già / Chế biến (Loại 3)',
    shortTag: 'Tối ưu nấu sốt & chế biến · Servo 3',
    description:
      'Cà chua già/chín kỹ, đậm vị và nhiều bột thịt, lý tưởng để nấu nước sốt, tương cà, súp hoặc chế biến công nghiệp với chi phí tiết kiệm.',
    highlights: [
      'Đậm vị tự nhiên, thích hợp nấu sốt & ép',
      'Chi phí tối ưu nhất cho quán ăn & chế biến',
      'Hỗ trợ đặt số lượng lớn theo kg',
    ],
    imageSrc: grade3Img,
  },
}

export function getProductMeta(grade: string): ProductMeta {
  const found = PRODUCTS_CONFIG[grade]
  if (found) return found
  return {
    grade,
    displayName: grade.replace(/_/g, ' '),
    shortTag: 'Nông sản tại vườn',
    description: 'Cà chua tươi được phân loại trực tiếp tại vườn Tomato Farm.',
    highlights: ['Thu hoạch mới mỗi ngày', 'Cân đo minh bạch theo kg'],
    imageSrc: fallbackImg,
  }
}

export function getStockBadgeInfo(stockKg: number): {
  label: string
  variant: 'confirmed' | 'draft' | 'cancelled'
} {
  if (stockKg <= 0) {
    return { label: 'Hết hàng', variant: 'cancelled' }
  }
  if (stockKg <= 20) {
    return { label: 'Sắp hết', variant: 'draft' }
  }
  return { label: 'Còn hàng', variant: 'confirmed' }
}
