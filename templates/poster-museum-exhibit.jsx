<Frame name="Museum exhibit poster" w={1056} h={1632} flex="col" p={64} gap={40} bg="#102F36">
  <Frame name="Collection ⇄" w="fill" h="fill" flex="col" gap={36}>
    <Frame name="Exhibition label" w="fill" h="hug" flex="col" justify="center" gap={18}>
      <Text name="Museum" w="fill" size={28} font="Titillium Web" weight={700} letterSpacing={5} color="#A0E3D7">TIDELINE GLASS MUSEUM</Text>
      <Text name="Exhibit" w="fill" size={144} font="Lora" lineHeight="115%" color="#FFF4DB">Night Glass</Text>
      <Text name="Subject" w="fill" size={40} font="Lora" italic color="#A0E3D7">A century of neon signs</Text>
    </Frame>
    <Frame name="Display case" w="fill" h="fill" flex="row" gap={24}>
      <Rectangle name="Sign photo?" w="fill" h="fill" bg={linearGradient([['#124C5B', 0], ['#73D2C4', 0.46], ['#FBE8AF', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
      <Frame name="Detail photos?" w="fill" h="fill" flex="col" gap={24}>
        <Ellipse name="Tube detail photo" w="fill" h="fill" bg={radialGradient([['#FFF4DB', 0], ['#FFAB80', 0.52], ['#EF7165', 1]])} />
        <Rectangle name="Reflection photo" w="fill" h="fill" bg={linearGradient([['#FBE8AF', 0], ['#73D2C4', 0.54], ['#124C5B', 1]])} />
      </Frame>
    </Frame>
    <Frame name="Visit" w="fill" h="hug" flex="col" justify="center" gap={18}>
      <Text name="Dates" w="fill" size={48} font="Lora" weight={500} color="#FFB191">February 6 – June 27, 2027</Text>
      <Text name="Hours" w="fill" size={34} font="Titillium Web" weight={600} color="#FFF4DB">Tuesday to Sunday · 10 am to 5 pm</Text>
      <Text name="Address" w="fill" size={30} font="Titillium Web" color="#FFF4DB">Kiln House · 70 Water Street, Tacoma</Text>
      <Text name="Admission" w="fill" size={30} font="Titillium Web" weight={700} color="#A0E3D7">$12 at the desk · Free for kids under 16</Text>
    </Frame>
  </Frame>
</Frame>
