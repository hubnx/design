<Frame name="Barbershop logo" w={1000} h={1000} flex="row" px={48} py={24} gap={36} items="center" justify="center" bg="#FCF1DA">
  <Frame name="Barber pole" w="hug" h="hug" flex="col" gap={6} items="center">
    <Vector name="Crown" w={108} h={52} bg="#16263B" d="M0 52V40H10C14 14 32 0 54 0S94 14 98 40H108V52Z" />
    <Frame name="Glass" w="hug" h="hug" flex="row">
      <Rectangle name="Left rail" w={8} h={212} bg="#16263B" />
      <Vector name="Spiral" w={80} h={212} bg="#C63227" d="M0 0H44L0 30Z M0 62L80 8V44L0 98Z M0 130L80 76V112L0 166Z M0 198L80 144V180L32 212H0Z" />
      <Rectangle name="Right rail" w={8} h={212} bg="#16263B" />
    </Frame>
    <Vector name="Base" w={108} h={52} bg="#16263B" d="M0 0H108V12H98C94 38 76 52 54 52S14 38 10 12H0Z" />
  </Frame>
  <Frame name="Shop sign" w="hug" h="hug" flex="col" gap={16} items="center">
    <Text name="Shop name" font="Bebas Neue" size={218} lineHeight="90%" letterSpacing="3%" color="#16263B">SIDECAR</Text>
    <Frame name="Enamel strip" w="fill" h="hug" flex="row" py={8} gap={28} items="center" justify="center" bg="#B82C22">
      <Star name="Left star?" points={5} innerRadius={0.45} w={24} h={24} bg="#FCF1DA" />
      <Text name="Trade" font="Montserrat" weight={800} size={38} letterSpacing="16%" color="#FFF8E9">BARBERSHOP</Text>
      <Star name="Right star?" points={5} innerRadius={0.45} w={24} h={24} bg="#FCF1DA" />
    </Frame>
    <Text name="Town and year" font="Montserrat" weight={700} size={23} letterSpacing="16%" color="#16263B">DAYTON, OHIO · EST. 2014</Text>
  </Frame>
</Frame>
