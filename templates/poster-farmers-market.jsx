<Frame name="Farmers market poster" w={1056} h={1632} flex="col" p={32} bg="#1B4332">
  <Frame name="Sheet" w="fill" h="fill" flex="col" p={52} gap={30} rounded={28} bg="#FAF5E4">
    <Frame name="Header" w="fill" h="hug" flex="col" items="center" gap={12}>
      <Text name="Season?" w="fill" textAlign="center" size={42} font="Caveat" weight={700} color="#9A3412">Every Saturday · May through October</Text>
      <Text name="Headline" w="fill" textAlign="center" size={88} font="Poppins" weight={800} lineHeight="100%" color="#143326">Cedar Creek Farmers Market</Text>
      <Frame name="Hours badge" w="hug" h="hug" py={12} px={28} rounded={999} bg="#9A3412">
        <Text name="Hours" size={24} font="Inter" weight={700} color="#FAF5E4">8:00 am – 1:00 pm · Rain or shine</Text>
      </Frame>
    </Frame>
    <Frame name="Market ⇄" w="fill" h="fill" flex="col" gap={26}>
      <Rectangle name="Produce photo?" w="fill" h="fill" rounded={24} fills={[linearGradient([['#FEF3C7', 0], ['#F5B971', 0.52], ['#7A9B6A', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Frame name="Vendors?" w="fill" h="hug" flex="row" gap={20} items="stretch">
        <Frame name="Produce tile" w="fill" h="hug" flex="col" p={22} gap={6} rounded={18} bg="#EFE6CC" justify="center">
          <Text name="Produce title" w="fill" size={24} font="Poppins" weight={700} color="#143326">Fresh harvest</Text>
          <Text name="Produce copy" w="fill" size={19} font="Inter" weight={400} color="#284B3B">Berries, greens, stone fruit &amp; sweet corn</Text>
        </Frame>
        <Frame name="Bakery tile" w="fill" h="hug" flex="col" p={22} gap={6} rounded={18} bg="#EFE6CC" justify="center">
          <Text name="Bakery title" w="fill" size={24} font="Poppins" weight={700} color="#143326">Artisan bakery</Text>
          <Text name="Bakery copy" w="fill" size={19} font="Inter" weight={400} color="#284B3B">Wood-fired sourdough, honey &amp; pies</Text>
        </Frame>
        <Frame name="Flowers tile" w="fill" h="hug" flex="col" p={22} gap={6} rounded={18} bg="#EFE6CC" justify="center">
          <Text name="Flowers title" w="fill" size={24} font="Poppins" weight={700} color="#143326">Cut flowers</Text>
          <Text name="Flowers copy" w="fill" size={19} font="Inter" weight={400} color="#284B3B">Dahlias, sunflowers &amp; herbs</Text>
        </Frame>
      </Frame>
    </Frame>
    <Text name="Music?" w="fill" textAlign="center" size={34} font="Caveat" weight={700} color="#9A3412">Live folk music all morning</Text>
    <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" py={22} px={30} rounded={18} bg="#1B4332">
      <Text name="Place" size={24} font="Inter" weight={600} color="#FAF5E4">Riverfront Plaza · 220 Mill St</Text>
      <Text name="Entry" size={24} font="Inter" weight={700} color="#FDE68A">Free entry · Free parking</Text>
    </Frame>
  </Frame>
</Frame>
