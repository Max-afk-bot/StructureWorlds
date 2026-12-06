package com.worldeditor.structureworld;

public final class BannerBoundsTest {
    private static void check(boolean value) { if (!value) throw new AssertionError(); }
    public static void main(String[] args) {
        check(new BannerBounds(20, 20, 300, 250).fits(360, 800));
        check(new BannerBounds(0, 0, 360, 800).fits(360, 800));
        for (BannerBounds value : new BannerBounds[]{
            new BannerBounds(-1, 20, 300, 250), new BannerBounds(20, -1, 300, 250),
            new BannerBounds(20, 20, 0, 250), new BannerBounds(20, 20, 300, -1),
            new BannerBounds(61, 20, 300, 250), new BannerBounds(20, 551, 300, 250),
            new BannerBounds(Double.NaN, 0, 300, 250), new BannerBounds(0, 0, Double.POSITIVE_INFINITY, 250)}) {
            check(!value.fits(360, 800));
        }
        BannerBounds value = new BannerBounds(0, 0, 300, 250);
        for (double size : new double[]{0, -1, Double.NaN, Double.POSITIVE_INFINITY, 100000}) {
            check(!value.fits(size, 800)); check(!value.fits(360, size));
        }
        System.out.println("Banner bounds: valid containers accepted; clipped, non-finite and invalid viewport layouts rejected.");
    }
}
