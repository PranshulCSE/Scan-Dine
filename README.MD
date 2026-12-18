# ScanDine
 
A QR-based digital menu and ordering system for a restaurant.
Customers scan the QR code on their table, browse the menu, place orders,
and pay (Razorpay online or at the counter). The restaurant manages everything
from an admin dashboard with live orders.
 
## Features (planned)
 
**Customer**
- Scan table QR, no app and no login (just name + phone)
- Browse menu with categories, search and veg filter
- Cart, special instructions, multiple orders in one table session
- Live order status (Placed, Preparing, Ready, Served)
- Request bill, apply coupon, pay online (Razorpay) or at counter
- Download e-bill (PDF) after payment
 
**Admin**
- Login with roles (owner / staff / kitchen)
- Menu and category management with image upload
- Table management and QR code generation
- Live orders dashboard (real-time with Socket.io)
- Unpaid table alerts, mark counter payments as paid
- Coupon management, GST settings, basic analytics
 
## Tech Stack
 
| Part | Technology |
|------|------------|
| Frontend | React, Vite, Tailwind CSS, shadcn/ui |
| Backend | Node.js, Express |
| Database | MongoDB (Mongoose) |
| Real-time | Socket.io |
| Payments | Razorpay |
| Others | JWT, Zod, Cloudinary, pdfkit, qrcode |
 
## Project Structure
 
```
scandine/
  backend/    -> Express API
  frontend/   -> React app (coming soon)
```
 
## Getting Started (backend)
 
```bash
cd backend
npm install
cp .env.example .env      # then fill in your values
npm run seed:admin        # creates the first owner account
npm run dev               # starts the API on http://localhost:5000
```
 
Health check: `GET http://localhost:5000/api/health`
 