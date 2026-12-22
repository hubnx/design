<Frame name="Website hero" w={1440} h={600} flex="col" px={72} py={56} bg="#0F2620" justify="center">
  <Frame name="Hero ⇄" w="fill" h="fill" flex="row" gap={56} items="center">
    <Frame name="Copy" w="fill" h="hug" flex="col" gap={22}>
      <Text name="Eyebrow?" w="fill" size={18} font="DM Sans" weight={700} letterSpacing="10%" color="#F5B82E">SPRING 2027 RELEASE · PORTLAND, OR</Text>
      <Text name="Headline" w="fill" size={64} font="Space Grotesk" weight={700} lineHeight="104%" letterSpacing="-2%" color="#F7F4EC">City bikes built for twenty winters</Text>
      <Text name="Subhead?" w="fill" size={22} font="DM Sans" weight={400} lineHeight="145%" color="#C7DDD4">Belt-drive steel frames assembled by hand. From $1,280 with free first-year tune-ups.</Text>
      <Frame name="Actions" w="fill" h="hug" flex="row" gap={20} items="center">
        <Frame name="Button" w="hug" h="hug" px={28} py={16} rounded={999} bg="#F5B82E">
          <Text name="Button label" size={18} font="Space Grotesk" weight={700} color="#0F2620">Book a test ride</Text>
        </Frame>
        <Text name="Url?" size={18} font="DM Sans" weight={500} color="#C7DDD4">kestrelcycles.example</Text>
      </Frame>
    </Frame>
    <Rectangle name="Bike photo?" w="fill" h="fill" rounded={28} fills={[linearGradient([['#E3C48F', 0], ['#7CA692', 0.55], ['#285446', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
  </Frame>
</Frame>
