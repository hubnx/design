<Frame name="Unboxing" w={1280} h={720} flex="col" p={36} gap={24} bg="#1628AC">
  <Rectangle name="Camera photo?" w="fill" h="fill" minH={96} rounded={16} fills={[linearGradient([['#9DAEFF', 0], ['#D2D6FF', 0.5], ['#ADA1E2', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
  <Frame name="Parcel" w="fill" h="hug" flex="row" gap={32} items="center">
    <Frame name="Headline" w="fill" h="hug" flex="col" gap={0}>
      <Text name="Reveal" font="Bebas Neue" size={204} lineHeight="104%" color="#FFFFFF">UNBOXING</Text>
    </Frame>
    <Frame name="Shipping label" w="hug" h="hug" flex="col" px={28} py={20} gap={12} rounded={12} bg="#FFDA43">
      <Text name="Product" font="Space Grotesk" size={38} weight={700} letterSpacing="-3%" color="#101537">My first 35mm camera</Text>
      <Frame name="Barcode decoration?" w="fill" h="hug" flex="row" gap={5}>
        {[6, 12, 3, 3, 9, 6, 3, 12, 6, 9, 3, 3, 12, 3, 9, 6, 3, 3, 9, 6, 12, 6, 3, 12, 9, 6, 3, 9, 12, 3, 6, 9, 5].map(width => <Rectangle name="Bar" w={width} h={42} bg="#101537" />)}
      </Frame>
    </Frame>
  </Frame>
</Frame>
