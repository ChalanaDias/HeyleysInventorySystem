# Use official lightweight Python 3.12 image
FROM python:3.12-slim

# Set working directory inside the container
WORKDIR /app

# Copy and install Python dependencies first for faster rebuilds
COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r /app/requirements.txt

# Recreate parent package folder so HeyleysInventorySystem.backend imports work
COPY backend /app/HeyleysInventorySystem/backend

# Set PYTHONPATH so Python resolves the root package
ENV PYTHONPATH=/app

# Render uses the PORT environment variable (defaults to 10000)
EXPOSE 10000

# Start FastAPI server with Uvicorn bound to Render's dynamic PORT
CMD ["sh", "-c", "uvicorn HeyleysInventorySystem.backend.app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]