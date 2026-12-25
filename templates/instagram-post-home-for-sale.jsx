<Frame name="Home for sale" w={1080} h={1080} flex="col" p={48} gap={24} bg="#ECECE8">
  <Frame name="Listing ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Frame name="Gallery ⇄" w="fill" h="fill" flex="row" gap={20}>
      <Rectangle name="Exterior photo?" w="fill" h="fill" rounded={20} bg={linearGradient([['#89A8B8', 0], ['#C9D6DB', 0.5], ['#D6B892', 1]], { transform: [[0.5, 0.85, 0], [-0.85, 0.5, 0.5]] })} />
      <Rectangle name="Kitchen photo?" w="fill" h="fill" rounded={20} bg={linearGradient([['#E8DFD1', 0], ['#C9B69C', 0.6], ['#9C8468', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
    </Frame>
    <Frame name="Property details" w="fill" h="hug" flex="col" p={34} gap={16} rounded={20} bg="#FFFFFF">
      <Frame name="Price row ⇄" w="fill" h="hug" flex="row" justify="between" items="center" gap={16}>
        <Frame name="Price group" w="fill" h="hug" flex="col" gap={4}>
          <Text name="Price qualifier" w="fill" size={20} font="DM Sans" weight={700} letterSpacing={2} color="#0E6356">GUIDE PRICE</Text>
          <Text name="Price" w="fill" size={64} font="Montserrat" weight={800} lineHeight="100%" color="#1C262B">£465,000</Text>
        </Frame>
        <Frame name="Specs" w="hug" h="hug" flex="row" px={22} py={14} rounded={14} bg="#ECECE8">
          <Text name="Rooms and size" size={23} font="DM Sans" weight={700} color="#1C262B">3 bed · 2 bath · 1,420 sq ft</Text>
        </Frame>
      </Frame>
      <Text name="Address" w="fill" size={32} font="Montserrat" weight={700} color="#1C262B">18 Cedar Crescent, York YO24</Text>
      <Text name="Tagline?" w="fill" size={24} font="DM Sans" weight={500} color="#445158">Sunlit Victorian terrace two minutes from Rowntree Park.</Text>
    </Frame>
  </Frame>
  <Frame name="Open house bar" w="fill" h="hug" flex="row" justify="between" items="center" px={32} py={20} rounded={16} bg="#1C262B" gap={16}>
    <Text name="Open house" w="fill" size={24} font="DM Sans" weight={700} color="#FFFFFF">Open house: Sat 22 May, 11 am – 2 pm</Text>
    <Text name="Agent" size={22} font="DM Sans" weight={600} color="#A6E3D7">Alder &amp; Stone · 01632 960 019</Text>
  </Frame>
</Frame>
