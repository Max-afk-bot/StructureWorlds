package com.worldeditor.structureworld;

/** Only fully visible, finite page rectangles may host native ad views. */
final class BannerBounds {
    final double x, y, width, height;
    BannerBounds(double x, double y, double width, double height) {
        this.x = x; this.y = y; this.width = width; this.height = height;
    }
    boolean fits(double viewportWidth, double viewportHeight) {
        return Double.isFinite(viewportWidth) && Double.isFinite(viewportHeight)
            && viewportWidth > 0 && viewportWidth <= 16384 && viewportHeight > 0 && viewportHeight <= 16384
            && Double.isFinite(x) && Double.isFinite(y) && Double.isFinite(width) && Double.isFinite(height)
            && x >= 0 && y >= 0 && width > 0 && height > 0
            && x + width <= viewportWidth && y + height <= viewportHeight;
    }
}
