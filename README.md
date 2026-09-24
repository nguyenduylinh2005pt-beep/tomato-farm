# Doan2 Tomato Ripeness Classification

Project phan loai mot qua ca chua moi lan thanh ba lop:

- `unripe`: chua chin
- `semi_ripe`: chin vua
- `fully_ripe`: chin

## Muc tieu

Xay dung prototype bang tai phan loai ca chua, co kha nang thu thap du lieu tu camera, huan luyen mo hinh classification va trien khai theo kien truc phu hop voi board ESP32 thuc te.

## Trang thai kien truc

Chua chot mot trong hai phuong an:

1. Laptop chay AI, gui nhan classification sang ESP32 de dieu khien servo.
2. ESP32-S3 chay AI truc tiep; camera/cach truyen anh se duoc chot sau khi xac minh dung board va bo nho PSRAM.

## Cau truc

- `ai/`: huan luyen, danh gia, quantization va export model.
- `firmware/`: firmware ESP32, dieu khien cam bien, dong co va servo.
- `data/`: huong dan dat dataset; khong commit anh lon vao Git.
- `docs/`: kien truc, quyet dinh ky thuat va ket qua thu nghiem.
- `shared/`: dinh nghia giao thuc trao doi du lieu.

## Nguyen tac du lieu

Dataset cong khai ban dau: **tomatOD**. Anh thuc te tu bang tai se duoc bo sung de fine-tune va kiem thu. Moi qua ca chua chi xuat hien mot lan trong mot tap train, validation hoac test de tranh ro ri du lieu.

