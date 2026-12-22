<Frame name="Art show poster" w={1056} h={1632} flex="col" p={68} gap={30} bg="#F5F1E8">
  <Frame name="Gallery bar" w="fill" h="hug" flex="row" justify="between" items="center">
    <Text name="Gallery" size={22} font="DM Sans" weight={700} letterSpacing="12%" color="#1C1917">ALDERBROOK GALLERY</Text>
    <Text name="Catalogue?" size={20} font="DM Sans" weight={500} letterSpacing="8%" color="#6B3A2A">EXHIBITION NO. 14</Text>
  </Frame>
  <Rectangle name="Top rule?" w="fill" h={2} bg="#C8B9A6" />
  <Frame name="Exhibition ⇄" w="fill" h="fill" flex="col" gap={32}>
    <Frame name="Artwork frame?" w="fill" h="fill" flex="col" p={28} rounded={12} bg="#E7DFD1">
      <Rectangle name="Artwork photo" w="fill" h="fill" rounded={6} fills={[linearGradient([['#DDD0BE', 0], ['#C68B6B', 0.52], ['#4A6670', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    </Frame>
    <Frame name="Title block" w="fill" h="hug" flex="col" items="center" justify="center" gap={12}>
      <Text name="Headline" w="fill" textAlign="center" size={96} font="Playfair Display" weight={600} lineHeight="104%" color="#1C1917">Still Water,{"\n"}Quiet Stone</Text>
      <Text name="Artist" w="fill" textAlign="center" size={34} font="Playfair Display" weight={400} italic color="#6B3A2A">New works by Maya Chen</Text>
      <Text name="Statement?" w="fill" textAlign="center" size={24} font="DM Sans" weight={400} color="#44403C">Hand-thrown stoneware vessels and coastal oil studies.</Text>
    </Frame>
  </Frame>
  <Rectangle name="Bottom rule?" w="fill" h={2} bg="#C8B9A6" />
  <Frame name="Visit" w="fill" h="hug" flex="row" justify="between" items="center" gap={24}>
    <Frame name="Schedule" w="fill" h="hug" flex="col" gap={4}>
      <Text name="Dates" w="fill" size={28} font="DM Sans" weight={700} color="#1C1917">Nov 5 – Dec 12 · Opening Fri 6 pm</Text>
      <Text name="Address" w="fill" size={22} font="DM Sans" weight={400} color="#44403C">318 Alderbrook St, Portland · Tue–Sun 11 am–6 pm</Text>
    </Frame>
    <Frame name="Admission" w="hug" h="hug" flex="col" items="end" gap={4}>
      <Text name="Entry" size={26} font="Playfair Display" weight={700} color="#6B3A2A">Free admission</Text>
      <Text name="Booking" size={20} font="DM Sans" weight={500} color="#44403C">No booking needed</Text>
    </Frame>
  </Frame>
</Frame>
