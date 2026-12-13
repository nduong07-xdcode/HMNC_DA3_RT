# Khí Quyển · Dự báo PM2.5 Bắc Kinh

Ứng dụng dự báo nồng độ PM2.5 sau một giờ cho 12 trạm. Thời gian trên dashboard là giờ quan trắc lịch sử tại Bắc Kinh (UTC+8) được simulator phát lại. Giao diện tiếng Việt, truy cập công khai.

[Mở dashboard trực tuyến](https://hmnc-da3-rt-dashboard.onrender.com) · [Swagger của Forecast API](https://hmnc-da3-rt-api.onrender.com/docs) · [Project trên Render](https://dashboard.render.com/project/prj-dcf7cpfb9u1s738kv250)

Swagger của từng mô hình cho phép kiểm tra metadata và gọi dự báo trực tiếp. [Random Forest](https://hmnc-da3-rt-rf.onrender.com/docs) · [Voting](https://hmnc-da3-rt-voting.onrender.com/docs) · [Stacking](https://hmnc-da3-rt-stacking.onrender.com/docs)

## Chạy trên máy

Dùng Python 3.12.6. Repository đã có trọng số của cả ba mô hình. Tại thư mục gốc, trên Windows PowerShell:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m scripts.dev
```

Trên Linux/macOS dùng `.venv/bin/python` sau khi tạo môi trường. Mở [dashboard](http://127.0.0.1:4173) hoặc [Swagger của Forecast API](http://127.0.0.1:8100/docs). Lệnh khởi động 5 tiến trình. Dùng Ctrl+C để dừng cả cụm. Chạy kiểm thử bằng `python -m pytest -q` trong môi trường đã cài.

## Kiến trúc

| Thành phần | Mã nguồn | Cổng local | Trách nhiệm |
| --- | --- | ---: | --- |
| Dashboard | `frontend/` | 4173 | Static Site, chọn trạm/mô hình, so sánh trạm, biểu đồ và sai số |
| Forecast API | `backend/` | 8100 | Đọc simulator, lưu lịch sử trong RAM, tạo đặc trưng và phân phối yêu cầu dự báo |
| Random Forest | `models/random_forest/` | 8201 | API, thuật toán, huấn luyện và artifact riêng |
| Voting | `models/voting/` | 8202 | Kết hợp RF, Extra Trees và histogram gradient boosting theo trọng số 0,40 / 0,35 / 0,25 |
| Stacking | `models/stacking/` | 8203 | Kết hợp ba bộ học bằng Ridge trên phần dữ liệu muộn hơn |

Mỗi dịch vụ mô hình công bố `GET /health`, `GET /v1/model`, `POST /v1/predict` và `/docs`. Payload dự báo gồm `schema_version` và `rows`, tối đa 12 trạm. Mỗi hàng chứa `station` và `values` theo đúng thứ tự `feature_columns` từ metadata. Giá trị thiếu được biểu diễn bằng JSON null. Dịch vụ kiểm tra phiên bản schema, số cột, mã trạm và checksum artifact khi khởi động.

Mỗi mô-đun có thể chạy riêng, ví dụ `python -m uvicorn models.voting.app:app --port 8202`. Gateway liên lạc qua HTTP. Hàng đợi riêng từng mô hình giữ batch mới nhất khi dịch vụ bận hoặc khởi động lại.

### API công khai

| Endpoint GET | Dữ liệu trả về |
| --- | --- |
| `/health`, `/api/v1/status` | Trạng thái WebSocket, session, sequence, số giờ đã đệm, số trạm đủ dữ liệu và trạng thái từng model |
| `/api/v1/model` | Phiên bản, các khoảng huấn luyện, tên đặc trưng và chỉ số validation/test theo trạm |
| `/api/v1/observations/latest` | Batch quan trắc gần nhất |
| `/api/v1/forecasts/latest?model=voting` | Dự báo +1h từ batch hiện tại |
| `/api/v1/forecasts/Dongsi?model=stacking` | Dự báo theo trạm |
| `/api/v1/dashboard?station=Dongsi&model=random_forest&hours=24` | Snapshot đồng nhất cho KPI, biểu đồ và bảng so sánh |

Consumer đọc `/api/v1/live`, nạp bù từ `/api/v1/live/events` rồi nối `/ws/v1/live`. Khi chưa có sự kiện trong lịch sử có sẵn, consumer thử `/api/v1/live/latest`. Consumer tự kết nối lại với thời gian chờ tăng dần. Buffer tối đa 73 mốc giờ. Sự kiện trùng bị bỏ qua. Khi đổi session, vòng lặp hoặc gặp khoảng trống chưa bù được, consumer bắt đầu đoạn lịch sử mới. Dự báo cần 25 mốc liên tục của trạm để tính lag 24h, và PM2.5 tại thời điểm gốc.

Dashboard lấy snapshot mỗi 4 giây. Dự báo tại giờ t được so với quan trắc đúng giờ t+1. Chỉ giữ dự báo trả về khi batch gốc còn hiện hành. MAE trực tuyến chỉ dùng các cặp đã có số đo thực tế trong cửa sổ đang chọn với đúng phiên bản mô hình. Sau khi gateway khởi động lại, lịch sử quan trắc được nạp bù và các cặp sai số mới tích lũy dần.

## Huấn luyện và đánh giá

Chạy ở thư mục gốc sau khi cài dependencies. Mỗi lệnh chỉ thay artifact và metadata trong mô-đun tương ứng.

```sh
python -m models.random_forest.train
python -m models.voting.train
python -m models.stacking.train
```

Pipeline tải ZIP gốc về `data/uci.zip`, kiểm tra SHA-256 và dùng toàn bộ 12 trạm. Với từng trạm, dựng lưới giờ, mã hóa thời gian theo chu kỳ, lag 1/2/3/6/12/24 giờ, rolling mean/std 3/6/12/24 giờ, và one-hot trạm. Rolling kết thúc tại t−1. Tập huấn luyện và luồng trực tuyến gọi cùng hàm trong `shared/features.py`. Những hàng thiếu PM2.5 hiện tại hoặc nhãn thật t+1 được loại khỏi tập có giám sát. Các đặc trưng số thiếu dùng trung vị học từ dữ liệu fit của từng pipeline.

Chia tập theo **giờ của nhãn t+1**. Train đến hết 2015 (290.024 mẫu), validation từ tháng 1 đến tháng 8/2016 (68.176 mẫu), test từ tháng 9/2016 đến hết tháng 2/2017 (50.692 mẫu). Chọn mặc định theo RMSE validation, sau đó huấn luyện lại trên train + validation và đánh giá trên test. Với Stacking, base learners học trên phần đầu của mỗi tập fit, Ridge học dự báo ngoài mẫu của bốn tháng cuối tập đó.

| Phương pháp | RMSE validation | MAE test | RMSE test | R² test |
| --- | ---: | ---: | ---: | ---: |
| Random Forest (mặc định) | 16,536 | 10,620 | 21,031 | 0,95488 |
| Voting | 16,777 | 10,510 | 20,887 | 0,95550 |
| Stacking | 16,911 | 10,616 | 20,942 | 0,95526 |

MAE và RMSE tính theo µg/m³. Baseline giữ nguyên PM2.5 tại t có RMSE test 22,904 µg/m³. Metadata của mỗi mô-đun cũng lưu baseline dùng lag 1 và kết quả theo từng trạm. Kết quả kiểm thử đo trên thời gian giữ riêng. Simulator phát lại chính bộ UCI nên sai số trực tuyến ở các thời điểm đã dùng để train có thể khác kết quả kiểm thử.

## Triển khai Render

[Blueprint đang hoạt động](https://dashboard.render.com/blueprint/exs-dcf7las0916s73a5uitg) đồng bộ với nhánh `main`. File `render.yaml` khai báo project **HMNC_DA3_RT**, môi trường Production, ba Python Web Service mô hình, một Python Web Service gateway và một Static Site. Cả bốn Web Service dùng gói Free. Khi có thay đổi trong một mô-đun, build filter cho phép triển khai riêng mô-đun đó. Mỗi tiến trình nạp model đã train từ Git. Frontend build bằng Node, không cần cài gói JavaScript.

| Biến | Nơi đặt | Công dụng |
| --- | --- | --- |
| `OBSERVATION_HTTP_URL` | Gateway | Origin của simulator, mặc định là dịch vụ trong đề |
| `RANDOM_FOREST_URL`, `VOTING_URL`, `STACKING_URL` | Gateway | Origin của ba Model API |
| `DEFAULT_MODEL` | Gateway | Mô hình mặc định, ban đầu là `random_forest` |
| `CORS_ORIGINS` | Gateway | Danh sách origin cách nhau bằng dấu phẩy, mặc định cho phép dashboard công khai đọc API |
| `FORECAST_API_URL` | Static Site lúc build | Origin của gateway. Blueprint truyền URL Render từ dịch vụ tương ứng |

Mở dashboard sau khi các service báo Live. Khi một model khởi động chậm, dashboard vẫn có thể hiển thị quan trắc. Chạy một worker cho gateway để giữ một buffer nhất quán. Render Free có hạn mức giờ chạy dùng chung cho cả workspace. [Giới hạn Render Free](https://render.com/docs/free)

## Nguồn

- Song Chen (2017), *Beijing Multi-Site Air Quality*, UCI Machine Learning Repository, CC BY 4.0. Dữ liệu đã được chuẩn hóa tên cột và chuyển thành đặc trưng theo giờ. [Bộ dữ liệu và giấy phép](https://archive.ics.uci.edu/dataset/501/beijing+multi+site+air+quality+data) · [DOI](https://doi.org/10.24432/C5RK5G)
- Dịch vụ phát lại quan trắc Bắc Kinh. [Tài liệu API](https://beijing-observation-simulator.onrender.com/docs)
- Ảnh Bắc Kinh trên giao diện là ảnh minh họa được tạo bằng AI. Font DM Sans phân phối theo SIL Open Font License trong `frontend/assets/FONT-LICENSE.txt`.
